using System.Security.Cryptography;
using System.Text.RegularExpressions;
using AIERP.Platform.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Xunit;

namespace AIERP.Api.IntegrationTests;

/// <summary>A fresh owned LocalDB only. No customer data or actual Vault credentials.</summary>
public sealed class TenantProvisioningStartupGuardTests
{
    private static string? Instance => Environment.GetEnvironmentVariable("NEXORA_PROVISIONING_GUARD_LOCALDB");
    private static bool Owned(string? value) => Regex.IsMatch(value ?? "", "^NxProvQA[0-9a-f]{10}$");
    public sealed class OwnedFactAttribute : FactAttribute
    {
        public OwnedFactAttribute()
        {
            if (!Owned(Instance)) Skip = "Requires a fresh generated NxProvQA disposable LocalDB.";
        }
    }

    [OwnedFact]
    public async Task Matching_signed_boundary_is_required_before_actual_worker_claims_a_job()
    {
        Assert.True(Owned(Instance));
        var cs = new SqlConnectionStringBuilder { DataSource = @"(localdb)\"+Instance,
            InitialCatalog = "master", IntegratedSecurity = true, Pooling = false,
            Encrypt = SqlConnectionEncryptOption.Optional, ConnectTimeout = 10 }.ConnectionString;
        await using var master = new SqlConnection(cs);
        await master.OpenAsync();
        Assert.Equal(true, await Scalar(master, """
            SELECT CONVERT(bit, CASE WHEN CONVERT(int,SERVERPROPERTY('IsLocalDB'))=1
            AND NOT EXISTS (SELECT 1 FROM sys.databases WHERE database_id>4)
            AND NOT EXISTS (SELECT 1 FROM sys.symmetric_keys WHERE name=N'##MS_DatabaseMasterKey##')
            THEN 1 ELSE 0 END);
            """));
        var login = "NxProvWorker_" + Guid.NewGuid().ToString("N");
        var pwd = Convert.ToBase64String(RandomNumberGenerator.GetBytes(36))+"Qa1!";
        var mkp = Convert.ToBase64String(RandomNumberGenerator.GetBytes(36))+"Qb2!";
        var baseFile = Path.Combine(AppContext.BaseDirectory, "NxProvQA" + Guid.NewGuid().ToString("N"));
        Assert.False(File.Exists(baseFile+".mdf") || File.Exists(baseFile+".ldf"));
        await Run(master, """
            DECLARE @ddl nvarchar(max)=N'CREATE DATABASE [AIERPPlatform] ON PRIMARY
                (NAME=N''AIERPPlatform'',FILENAME=N'''+REPLACE(@data,N'''',N'''''')+N''')
                LOG ON (NAME=N''AIERPPlatform_log'',FILENAME=N'''+REPLACE(@log,N'''',N'''''')+N''');';
            EXEC sys.sp_executesql @ddl;
            """,("@data",baseFile+".mdf"),("@log",baseFile+".ldf"));
        try
        {
            await Run(master,"DECLARE @s nvarchar(max)=N'CREATE MASTER KEY ENCRYPTION BY PASSWORD='+QUOTENAME(@p,'''')+N';';EXEC sys.sp_executesql @s;",("@p",mkp));
            await Run(master,"DECLARE @s nvarchar(max)=N'CREATE LOGIN '+QUOTENAME(@u)+N' WITH PASSWORD='+QUOTENAME(@p,'''')+N', CHECK_POLICY=ON, CHECK_EXPIRATION=OFF;';EXEC sys.sp_executesql @s;",("@u",login),("@p",pwd));
            var worker = new SqlConnectionStringBuilder(cs) { InitialCatalog="AIERPPlatform",IntegratedSecurity=false,UserID=login,Password=pwd }.ConnectionString;
            master.ChangeDatabase("AIERPPlatform");
            // Minimal synthetic table contract needed for DBA installation and queue observation.
            await Run(master,"""
                CREATE TABLE dbo.Tenants(Id uniqueidentifier PRIMARY KEY,IsActive bit NOT NULL);
                CREATE TABLE dbo.TenantProvisioningJobs(Id uniqueidentifier PRIMARY KEY, TenantId uniqueidentifier NOT NULL, RequestedByUserId uniqueidentifier NOT NULL,
                    Status int NOT NULL, AttemptCount int NOT NULL, LeaseOwner nvarchar(100) NULL, LeaseExpiresAt datetimeoffset NULL, NextAttemptAt datetimeoffset NOT NULL,
                    CreatedAt datetimeoffset NOT NULL, UpdatedAt datetimeoffset NOT NULL,CompletedAt datetimeoffset NULL,ErrorCode nvarchar(128) NULL);
                CREATE TABLE dbo.TenantDatabaseCatalog(TenantId uniqueidentifier PRIMARY KEY,DatabaseName sysname NOT NULL,State int NOT NULL);
                CREATE TABLE dbo.DatabaseSeparationComponentStates(Component nvarchar(64) PRIMARY KEY,DatabaseName sysname NOT NULL,State int NOT NULL);
                CREATE TABLE dbo.AuditEvents(Id int IDENTITY PRIMARY KEY,TenantId uniqueidentifier,UserId uniqueidentifier,Action nvarchar(128),Resource nvarchar(128),OccurredAt datetimeoffset);
                DECLARE @tenant uniqueidentifier=NEWID();
                INSERT dbo.Tenants VALUES(@tenant,0);
                INSERT dbo.TenantProvisioningJobs VALUES(NEWID(),@tenant,NEWID(),1,0,NULL,NULL,DATEADD(day,-1,SYSUTCDATETIME()),SYSUTCDATETIME(),SYSUTCDATETIME(),NULL,NULL);
                """);
            var scriptPath=Path.Combine(AppContext.BaseDirectory,"Install-TenantProvisioningBoundary.sql");
            var script=Regex.Replace(await File.ReadAllTextAsync(scriptPath),@"(?m)^\s*:ON ERROR EXIT\s*$","")
                .Replace("$"+"(TenantProvisioningLoginName)",login,StringComparison.Ordinal);
            async Task Install()
            {
                foreach(var batch in Regex.Split(script,@"(?im)^\s*GO\s*(?:--[^\r\n]*)?$").Where(s=>!string.IsNullOrWhiteSpace(s)))
                    await Run(master,batch);
                master.ChangeDatabase("master");
            }
            await Install();
            await TenantProvisioningBoundaryGuard.AssertReadyAsync(worker, CancellationToken.None);
            var thumb=(byte[])(await Scalar(master,"SELECT thumbprint FROM sys.certificates WHERE name=N'NexoraTenantProvisioningSigner';"))!;
            // No server-wide privilege or certificate control introduced.
            await using (var probe = new SqlConnection(new SqlConnectionStringBuilder(worker){ InitialCatalog="master" }.ConnectionString))
            {
                await probe.OpenAsync();
                Assert.Equal(true,await Scalar(probe,"""
                    SELECT CONVERT(bit,CASE WHEN HAS_PERMS_BY_NAME(N'NexoraTenantProvisioningSigner',N'CERTIFICATE',N'VIEW DEFINITION')=1
                    AND HAS_PERMS_BY_NAME(N'NexoraTenantProvisioningSigner',N'CERTIFICATE',N'CONTROL')=0
                    AND HAS_PERMS_BY_NAME(NULL,NULL,N'CONTROL SERVER')=0 AND HAS_PERMS_BY_NAME(NULL,NULL,N'ALTER ANY LOGIN')=0 THEN 1 ELSE 0 END);
                    """));
            }
            Console.WriteLine("PROVISION_GUARD_VALID_SIGNED_BOUNDARY_AND_NARROW_METADATA_PASS");

            async Task RefuseAndPreserveQueue(string label)
            {
                await Assert.ThrowsAsync<TenantProvisioningBoundaryNotReadyException>(()=>TenantProvisioningBoundaryGuard.AssertReadyAsync(worker,CancellationToken.None));
                var port=new DeniedCredentialPort();
                var config=new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string,string?>{{"ConnectionStrings:Provisioning",worker}}).Build();
                var logger=new GuardLogger();
                using var running=new TenantProvisioningWorker(config,port,port,logger);
                using var deadline=new CancellationTokenSource(TimeSpan.FromSeconds(20));
                await running.StartAsync(deadline.Token);
                try { await logger.Refusal.Task.WaitAsync(deadline.Token); }
                finally { await running.StopAsync(CancellationToken.None); }
                master.ChangeDatabase("AIERPPlatform");
                Assert.Equal(true,await Scalar(master,"""
                    SELECT CONVERT(bit, CASE WHEN EXISTS(SELECT 1 FROM dbo.TenantProvisioningJobs
                        WHERE Status=1 AND AttemptCount=0 AND LeaseOwner IS NULL AND LeaseExpiresAt IS NULL AND ErrorCode IS NULL)
                        AND NOT EXISTS(SELECT 1 FROM dbo.AuditEvents) AND NOT EXISTS(SELECT 1 FROM dbo.Tenants WHERE IsActive=1)
                        AND NOT EXISTS(SELECT 1 FROM dbo.TenantDatabaseCatalog) THEN 1 ELSE 0 END);
                    """));
                master.ChangeDatabase("master");
                Assert.Equal(0,port.Calls);
                Console.WriteLine(label);
            }

            // Exact preceding SQL boundary grants did not expose signer metadata: never consume a retry.
            await Run(master,$"REVOKE VIEW DEFINITION ON CERTIFICATE::[NexoraTenantProvisioningSigner] FROM [{login}];");
            await RefuseAndPreserveQueue("PROVISION_GUARD_PREVIOUS_BOUNDARY_UNREADY_QUEUE_UNCHANGED_PASS");
            await Install();
            await TenantProvisioningBoundaryGuard.AssertReadyAsync(worker,CancellationToken.None);

            // A missing signature during CREATE OR ALTER must deny even if the name and ABI remain.
            await Run(master,"DROP SIGNATURE FROM OBJECT::dbo.NexoraEnsureTenantSqlLogin BY CERTIFICATE [NexoraTenantProvisioningSigner];");
            await RefuseAndPreserveQueue("PROVISION_GUARD_UNSIGNED_MODULE_QUEUE_UNCHANGED_PASS");
            await Install();
            // A genuinely signed legacy shape is still not a compatible new Worker boundary.
            await Run(master,"CREATE OR ALTER PROCEDURE dbo.NexoraEnsureTenantSqlLogin @TenantId uniqueidentifier,@Component tinyint,@Password nvarchar(512) AS BEGIN RETURN; END;");
            await Run(master,"ADD SIGNATURE TO OBJECT::dbo.NexoraEnsureTenantSqlLogin BY CERTIFICATE [NexoraTenantProvisioningSigner];");
            await RefuseAndPreserveQueue("PROVISION_GUARD_SIGNED_LEGACY_ABI_QUEUE_UNCHANGED_PASS");
            await Install();
            await TenantProvisioningBoundaryGuard.AssertReadyAsync(worker,CancellationToken.None);
            Assert.Equal(thumb,(byte[])(await Scalar(master,"SELECT thumbprint FROM sys.certificates WHERE name=N'NexoraTenantProvisioningSigner';"))!);
            Console.WriteLine("PROVISION_GUARD_REINSTALL_SAME_CERT_RESTORES_READINESS_PASS");
            // A brief synthetic direct server-level grant is detected; revoke it in this owned LocalDB.
            await Run(master,$"GRANT CREATE ANY DATABASE TO [{login}];");
            try { await RefuseAndPreserveQueue("PROVISION_GUARD_OVERPRIVILEGED_WORKER_QUEUE_UNCHANGED_PASS"); }
            finally { await Run(master,$"REVOKE CREATE ANY DATABASE FROM [{login}];"); }
            await TenantProvisioningBoundaryGuard.AssertReadyAsync(worker,CancellationToken.None);
        }
        finally
        {
            master.ChangeDatabase("master");
            await Run(master,"ALTER DATABASE [AIERPPlatform] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [AIERPPlatform];");
            Assert.False(File.Exists(baseFile+".mdf") || File.Exists(baseFile+".ldf"));
        }
    }

    private static async Task Run(SqlConnection connection,string sql,params (string Name, object Value)[] parameters)
    {
        await using var c=connection.CreateCommand(); c.CommandText=sql; c.CommandTimeout=30;
        foreach(var p in parameters)c.Parameters.AddWithValue(p.Name,p.Value);
        await c.ExecuteNonQueryAsync();
    }
    private static async Task<object?> Scalar(SqlConnection connection,string sql)
    {
        await using var c=connection.CreateCommand();c.CommandText=sql;return await c.ExecuteScalarAsync();
    }
    private sealed class DeniedCredentialPort : ITenantSqlCredentialReader,ITenantSqlCredentialWriter
    {
        public int Calls;
        public Task<TenantSqlCredential> ReadAsync(Guid tenantId,TenantSqlDatabaseComponent component,string secretReference,CancellationToken ct=default)
        { Interlocked.Increment(ref Calls);throw new InvalidOperationException("Unexpected credential call."); }
        public Task WriteAsync(Guid tenantId,TenantSqlDatabaseComponent component,TenantSqlCredential credential,CancellationToken ct=default)
        { Interlocked.Increment(ref Calls);throw new InvalidOperationException("Unexpected credential call."); }
    }
    private sealed class GuardLogger:ILogger<TenantProvisioningWorker>
    {
        public TaskCompletionSource<bool> Refusal {get;}=new(TaskCreationOptions.RunContinuationsAsynchronously);
        public IDisposable? BeginScope<TState>(TState state) where TState:notnull=>null;
        public bool IsEnabled(LogLevel level)=>true;
        public void Log<TState>(LogLevel level,EventId eventId,TState state,Exception? exception,Func<TState,Exception?,string> formatter)
        {
            if(level==LogLevel.Warning && formatter(state,exception).Contains("no job was claimed",StringComparison.Ordinal)) Refusal.TrySetResult(true);
        }
    }
}
