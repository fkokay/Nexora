using System.Collections.Concurrent;
using System.Data;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using AIERP.Platform.Domain;
using AIERP.Platform.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Xunit;

namespace AIERP.Api.IntegrationTests;

// Opt-in clone-only acceptance. Uses the real worker, signed SQL boundary and migrations.
// The in-process credential port is explicitly NOT Vault, and never writes outside this test.
public sealed class ProvisioningPhysicalLocalAcceptanceTests
{
    private const string LocalInstanceVariable = "NEXORA_PROVISIONING_PHYSICAL_LOCALDB";
    private const string ProofRootVariable = "NEXORA_PROVISIONING_PHYSICAL_ROOT";

    public sealed class OwnedLocalDbFactAttribute : FactAttribute
    {
        public OwnedLocalDbFactAttribute()
        {
            if (!IsOwnedInstance(Environment.GetEnvironmentVariable(LocalInstanceVariable))
                || string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(ProofRootVariable)))
                Skip = "Requires a generated NxProvPairQA disposable LocalDB instance and an owned proof directory.";
        }
    }

    [OwnedLocalDbFact]
    public async Task Signed_worker_creates_physical_ERP_and_Studio_checks_failure_and_recovers_both()
    {
        var owned = Environment.GetEnvironmentVariable(LocalInstanceVariable);
        var rawRoot = Environment.GetEnvironmentVariable(ProofRootVariable);
        Assert.True(IsOwnedInstance(owned));
        Assert.True(Path.IsPathFullyQualified(rawRoot!));
        var proofRoot = Path.GetFullPath(rawRoot!);
        Assert.True(Directory.Exists(proofRoot));
        var boundaryScript = Path.Combine(proofRoot, "Install-TenantProvisioningBoundary.sql");
        const string platformName = "AIERPPlatform";
        var tenant = Guid.NewGuid();
        var source = Guid.NewGuid();
        var user = Guid.NewGuid();
        var erp = TenantSqlCredentialPath.DatabaseName(tenant, TenantSqlDatabaseComponent.Erp);
        var studio = TenantSqlCredentialPath.DatabaseName(tenant, TenantSqlDatabaseComponent.AiStudio);
        var component = TenantDatabaseRouting.StudioComponentKey(tenant);
        var workerName = "NxProvPairWorker_" + Guid.NewGuid().ToString("N");
        var workerKey = Convert.ToBase64String(RandomNumberGenerator.GetBytes(40)) + "Qa1!";
        var masterKey = Convert.ToBase64String(RandomNumberGenerator.GetBytes(40)) + "Qb2!";
        var masterCs = new SqlConnectionStringBuilder { DataSource = @"(localdb)\" + owned, InitialCatalog = "master",
            IntegratedSecurity = true, Pooling = false, Encrypt = SqlConnectionEncryptOption.Optional, ConnectTimeout = 10 }.ConnectionString;
        string At(string catalog) => new SqlConnectionStringBuilder(masterCs) { InitialCatalog = catalog }.ConnectionString;
        var platformCs = At(platformName);
        PlatformDbContext Platform() => new(new DbContextOptionsBuilder<PlatformDbContext>().UseSqlServer(platformCs, x => x.CommandTimeout(90)).Options);
        await using var master = new SqlConnection(masterCs);
        await master.OpenAsync();
        Assert.True(await Scalar(master, """
            SELECT CONVERT(bit,CASE WHEN CONVERT(int,SERVERPROPERTY('IsLocalDB'))=1
             AND DB_ID('AIERPPlatform') IS NULL AND NOT EXISTS (SELECT 1 FROM sys.databases WHERE database_id > 4)
             AND NOT EXISTS (SELECT 1 FROM sys.symmetric_keys WHERE name=N'##MS_DatabaseMasterKey##') THEN 1 ELSE 0 END);
            """) is true);
        var dbPath = Path.Combine(proofRoot, "NxProvPair" + Guid.NewGuid().ToString("N"));
        Assert.False(File.Exists(dbPath+".mdf") || File.Exists(dbPath+".ldf"));
        await Run(master, $"CREATE DATABASE [AIERPPlatform] ON PRIMARY (NAME=N'AIERPPlatform', FILENAME={Lit(dbPath+".mdf")}) LOG ON (NAME=N'AIERPPlatform_log', FILENAME={Lit(dbPath+".ldf")});");
        try
        {
            await using (var p = Platform())
            {
                await p.Database.MigrateAsync();
                p.Users.Add(new AppUser { Id = user, Email = $"{user:N}@example.invalid", DisplayName = "Synthetic provisioning worker requester",
                    PasswordHash = "unused-fixture", IsActive = false });
                p.Tenants.AddRange(new Tenant { Id = source, Name = "Synthetic source identity only", Slug = "provisioning-source", IsActive = true },
                    new Tenant { Id = tenant, Name = "Synthetic provisioning pair", Slug = "provisioning-next", IsActive = false, BaseCurrencyCode = "TRY" });
                p.TenantProvisioningJobs.Add(new TenantProvisioningJob { TenantId = tenant, RequestedByUserId = user,
                    IdempotencyKeyHash = new string('B', 64), PayloadSha256 = new string('C', 64) });
                await p.SaveChangesAsync();
            }
            await Run(master, "DECLARE @s nvarchar(max)=N'CREATE MASTER KEY ENCRYPTION BY PASSWORD='+QUOTENAME(@p,'''')+N';'; EXEC sys.sp_executesql @s;", ("@p", masterKey));
            await Run(master, """
                 DECLARE @s nvarchar(max)=N'CREATE LOGIN '+QUOTENAME(@login)+N' WITH PASSWORD='+
                     QUOTENAME(@p,'''')+N', CHECK_POLICY=ON, CHECK_EXPIRATION=OFF;';
                 EXEC sys.sp_executesql @s;
                 """, ("@login", workerName), ("@p", workerKey));
            var script = Regex.Replace(await File.ReadAllTextAsync(boundaryScript), @"(?m)^\s*:ON ERROR EXIT\s*$", "");
            script = script.Replace("$" + "(TenantProvisioningLoginName)", workerName, StringComparison.Ordinal);
            foreach (var batch in Regex.Split(script, @"(?im)^\s*GO\s*(?:--[^\r\n]*)?$").Where(x => !string.IsNullOrWhiteSpace(x)))
                await Run(master, batch);
            // The script ends in Platform. Clear catalog context before the artifact checks.
            master.ChangeDatabase("master");
            var workerCs = new SqlConnectionStringBuilder(platformCs) { UserID = workerName, Password = workerKey, IntegratedSecurity = false }.ConnectionString;
            await using (var permissionProbe = new SqlConnection(new SqlConnectionStringBuilder(workerCs) { InitialCatalog = "master" }.ConnectionString))
            {
                await permissionProbe.OpenAsync();
                Assert.True(await Scalar(permissionProbe,
                    "SELECT CAST(CASE WHEN IS_SRVROLEMEMBER('sysadmin')=0 AND IS_SRVROLEMEMBER('dbcreator')=0 AND IS_SRVROLEMEMBER('securityadmin')=0 THEN 1 ELSE 0 END AS bit);")
                    is true);
            }
            Console.WriteLine("PROVISION_PAIR_LOCAL_SIGNED_SQL_BOUNDARY_INSTALLED_PASS");
            var secrets = new OwnedCredentialPort(tenant);
            var configuration = new ConfigurationBuilder().AddInMemoryCollection(
                new Dictionary<string, string?> { ["ConnectionStrings:Provisioning"] = workerCs }).Build();
            using var deadline = new CancellationTokenSource(TimeSpan.FromMinutes(12));
            using (var worker = new TenantProvisioningWorker(configuration, secrets, secrets, new SanitizedWorkerLogger()))
            {
                await worker.StartAsync(deadline.Token);
                try
                {
                    await Eventually(async () =>
                    {
                        await using var p = Platform();
                        var j = await p.TenantProvisioningJobs.AsNoTracking().SingleAsync(x => x.TenantId == tenant);
                        return j.AttemptCount == 1 && j.Status == TenantProvisioningJobStatus.Queued && j.ErrorCode != null;
                    }, deadline.Token);
                }
                finally { await worker.StopAsync(CancellationToken.None); }
            }
            await using (var p = Platform())
            {
                Assert.Equal(TenantDatabaseProvisioningState.Ready, (await p.TenantDatabaseCatalog.AsNoTracking().SingleAsync(x => x.TenantId == tenant)).State);
                Assert.Equal(TenantDatabaseProvisioningState.Failed, (await p.DatabaseSeparationComponentStates.AsNoTracking().SingleAsync(x => x.Component == component)).State);
                Assert.False((await p.Tenants.AsNoTracking().SingleAsync(x => x.Id == tenant)).IsActive);
                Assert.False(await p.AuditEvents.AnyAsync(x => x.TenantId == tenant && x.Action.StartsWith("tenant.provisioning.ready")));
                Assert.Equal(1, secrets.FailedStudioWriteCount);
            }
            Assert.True(await Scalar(master, "SELECT CONVERT(bit,CASE WHEN DB_ID(@erp) IS NOT NULL AND DB_ID(@studio) IS NOT NULL AND DB_ID(@erp)<>DB_ID(@studio) THEN 1 ELSE 0 END);",
                ("@erp", erp), ("@studio", studio)) is true);
            Console.WriteLine("PROVISION_PAIR_STUDIO_FAILURE_REMAINS_INACTIVE_PASS");
            // Probe the signed lease contract only while the actual Worker is stopped and the synthetic company inactive.
            await using (var workerMaster = new SqlConnection(new SqlConnectionStringBuilder(workerCs) { InitialCatalog = "master" }.ConnectionString))
            {
                await workerMaster.OpenAsync();
                const string signed = "EXEC dbo.NexoraEnsureTenantSqlLogin @TenantId=@tenant,@Component=1,@Password=@candidate;";
                Assert.Equal(51024, (await Assert.ThrowsAsync<SqlException>(() => Run(workerMaster, signed,
                    ("@tenant", tenant), ("@candidate", Convert.ToBase64String(RandomNumberGenerator.GetBytes(40)) + "Qa1!")))).Number);
                Assert.Equal(51021, (await Assert.ThrowsAsync<SqlException>(() => Run(workerMaster, signed,
                    ("@tenant", source), ("@candidate", Convert.ToBase64String(RandomNumberGenerator.GetBytes(40)) + "Qa1!")))).Number);
            }
            await using (var ownedPlatform = new SqlConnection(platformCs))
            await using (var workerMaster = new SqlConnection(new SqlConnectionStringBuilder(workerCs) { InitialCatalog = "master" }.ConnectionString))
            {
                await ownedPlatform.OpenAsync(); await workerMaster.OpenAsync();
                var jobId = Assert.IsType<Guid>(await Scalar(ownedPlatform, "SELECT Id FROM dbo.TenantProvisioningJobs WHERE TenantId=@t;", ("@t", tenant)));
                var owner = Guid.NewGuid().ToString("N");
                const string signed = """
                    EXEC dbo.NexoraEnsureTenantSqlLogin @TenantId=@tenant,@Component=1,@Password=@candidate,
                     @ReturnCanonicalSid=1,@ProvisioningJobId=@job,@LeaseOwner=@owner;
                    """;
                var candidate = Convert.ToBase64String(RandomNumberGenerator.GetBytes(40)) + "Qa1!";
                await Run(ownedPlatform, "UPDATE dbo.TenantProvisioningJobs SET Status=2,LeaseOwner=@owner,LeaseExpiresAt=DATEADD(MINUTE,1,SYSUTCDATETIME()) WHERE Id=@id;",
                    ("@id", jobId), ("@owner", owner));
                try
                {
                    // Wrong ID or owner must fail despite a different valid lease on this exact tenant.
                    Assert.Equal(51024, (await Assert.ThrowsAsync<SqlException>(() => Run(workerMaster, signed, ("@tenant", tenant),
                        ("@candidate", candidate), ("@job", Guid.NewGuid()), ("@owner", owner)))).Number);
                    Assert.Equal(51024, (await Assert.ThrowsAsync<SqlException>(() => Run(workerMaster, signed, ("@tenant", tenant),
                        ("@candidate", candidate), ("@job", jobId), ("@owner", Guid.NewGuid().ToString("N"))))).Number);
                    await Run(ownedPlatform, "UPDATE dbo.TenantProvisioningJobs SET LeaseExpiresAt=DATEADD(MINUTE,-1,SYSUTCDATETIME()) WHERE Id=@id;", ("@id", jobId));
                    Assert.Equal(51024, (await Assert.ThrowsAsync<SqlException>(() => Run(workerMaster, signed, ("@tenant", tenant),
                        ("@candidate", candidate), ("@job", jobId), ("@owner", owner)))).Number);
                }
                finally
                {
                    await Run(ownedPlatform, "UPDATE dbo.TenantProvisioningJobs SET Status=1,LeaseOwner=NULL,LeaseExpiresAt=NULL WHERE Id=@id;", ("@id", jobId));
                }
            }
            // A different Worker leases the original queued job after the failed Studio publish.
            await using (var p = Platform())
            {
                var j = await p.TenantProvisioningJobs.SingleAsync(x => x.TenantId == tenant);
                j.NextAttemptAt = DateTimeOffset.UtcNow.AddSeconds(-1);
                await p.SaveChangesAsync();
            }
            using (var worker = new TenantProvisioningWorker(configuration, secrets, secrets, new SanitizedWorkerLogger()))
            {
                await worker.StartAsync(deadline.Token);
                try
                {
                    await Eventually(async () =>
                    {
                        await using var p = Platform();
                        var j = await p.TenantProvisioningJobs.AsNoTracking().SingleAsync(x => x.TenantId == tenant);
                        if (j.Status == TenantProvisioningJobStatus.Failed) throw new InvalidOperationException("The owned fixture retry failed.");
                        return j.AttemptCount == 2 && j.Status == TenantProvisioningJobStatus.Completed;
                    }, deadline.Token);
                    await using var p = Platform();
                    var entry = await p.TenantDatabaseCatalog.AsNoTracking().SingleAsync(x => x.TenantId == tenant);
                    var state = await p.DatabaseSeparationComponentStates.AsNoTracking().SingleAsync(x => x.Component == component);
                    Assert.Equal(erp,entry.DatabaseName); Assert.Equal(studio,state.DatabaseName);
                    Assert.Equal(TenantDatabaseProvisioningState.Ready,entry.State); Assert.Equal(TenantDatabaseProvisioningState.Ready,state.State);
                    Assert.True((await p.Tenants.AsNoTracking().SingleAsync(x => x.Id == tenant)).IsActive);
                    Assert.Equal(1,await p.AuditEvents.CountAsync(x => x.TenantId == tenant && x.Action == "tenant.provisioning.ready"));
                    Assert.False(await p.AuditEvents.AnyAsync(x => x.TenantId == tenant && x.Action == "tenant.provisioning.ready-held"));
                    Console.WriteLine("PROVISION_PAIR_ACTUAL_WORKER_DUAL_CATALOG_RETRY_PASS");
                }
                finally { await worker.StopAsync(CancellationToken.None); }
            }
            await using var erpRuntime = await ProbeRuntimeAsync(secrets, platformCs, tenant, TenantSqlDatabaseComponent.Erp, erp, studio, platformName);
            await using var studioRuntime = await ProbeRuntimeAsync(secrets, platformCs, tenant, TenantSqlDatabaseComponent.AiStudio, studio, erp, platformName);
            // No real checkout or finance data: a tenant-owned synthetic sentinel through each isolated credential.
            var erpSentinel = Guid.NewGuid().ToString("N"); var studioSentinel = Guid.NewGuid().ToString("N");
            const string insert = "INSERT dbo.AuditEvents(TenantId,Action,Resource,OccurredAt) VALUES(@tenant,N'qa.physical-pair',@ref,SYSUTCDATETIME());";
            await Run(erpRuntime, insert, ("@tenant", tenant), ("@ref", erpSentinel));
            await Run(studioRuntime, insert, ("@tenant", tenant), ("@ref", studioSentinel));
            await erpRuntime.DisposeAsync(); await studioRuntime.DisposeAsync();
            var erpRead = await PairShapeAsync(At(erp), tenant, isStudio: false, erpSentinel);
            var studioRead = await PairShapeAsync(At(studio), tenant, isStudio: true, studioSentinel);
            await using (var workerErp = new SqlConnection(new SqlConnectionStringBuilder(workerCs) { InitialCatalog = erp }.ConnectionString))
            {
                await workerErp.OpenAsync();
                var generator = typeof(TenantDatabaseProvisioner).GetMethod("BuildDatabaseAccessSql",
                    System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Static)!;
                var runtime = await secrets.ReadAsync(tenant, TenantSqlDatabaseComponent.Erp, TenantSqlCredentialPath.ForTenant(tenant, TenantSqlDatabaseComponent.Erp));
                var mappingSql = (string)generator.Invoke(null, [TenantSqlDatabaseComponent.Erp, runtime.UserName, true])!;
                Assert.Equal(51001, (await Assert.ThrowsAsync<SqlException>(() => Run(workerErp, mappingSql,
                    ("@canonicalLoginSid", new byte[16])))).Number);
            }
            Console.WriteLine("PROVISION_PAIR_WRONG_SID_UNAUTHORIZED_AND_EXPIRED_LEASE_REFUSED_PASS");
            Console.WriteLine($"PROVISION_PAIR_DDL_AND_RUNTIME_ISOLATION_PASS ERP_MIGRATIONS={erpRead.Migrations.Length} STUDIO_MIGRATIONS={studioRead.Migrations.Length}");
            await RestoreAsync(master, At, proofRoot, erp, tenant, false, erpSentinel, erpRead);
            await RestoreAsync(master, At, proofRoot, studio, tenant, true, studioSentinel, studioRead);
            Console.WriteLine("PROVISION_PAIR_ERP_STUDIO_BACKUP_RESTORE_READBACK_PASS");
        }
        finally
        {
            SqlConnection.ClearAllPools();
            foreach (var db in new[] { studio, erp, platformName })
                await DropOwnedAsync(master, db);
        }
    }

    private sealed record Shape(Guid Tenant, bool Active, string Sentinel, string[] Migrations);
    private static async Task<Shape> PairShapeAsync(string connectionString, Guid tenant, bool isStudio, string sentinel)
    {
        await using var connection = new SqlConnection(connectionString); await connection.OpenAsync();
        var observed = await Scalar(connection, "SELECT Id FROM dbo.Tenants;");
        Assert.Equal(tenant, observed);
        Assert.Equal(1, await Scalar(connection, "SELECT COUNT(*) FROM dbo.Tenants;"));
        Assert.Equal(false, await Scalar(connection, "SELECT IsActive FROM dbo.Tenants WHERE Id=@tenant;", ("@tenant", tenant)));
        var physical = await Scalar(connection, """
            SELECT CONVERT(bit,CASE WHEN OBJECT_ID(N'dbo.StudioConversations',N'U') IS NOT NULL
                AND OBJECT_ID(N'dbo.InventoryTransactions',N'U') IS NULL THEN 1 ELSE 0 END);
            """);
        Assert.Equal(isStudio, physical);
        if (!isStudio) Assert.True(await Scalar(connection, "SELECT CONVERT(bit,CASE WHEN OBJECT_ID(N'dbo.InventoryTransactions',N'U') IS NOT NULL AND OBJECT_ID(N'dbo.StudioConversations',N'U') IS NULL THEN 1 ELSE 0 END);") is true);
        var ids = new List<string>();
        await using (var cmd = connection.CreateCommand())
        {
            cmd.CommandText = "SELECT MigrationId FROM dbo.__EFMigrationsHistory ORDER BY MigrationId;";
            await using var reader = await cmd.ExecuteReaderAsync();
            while (await reader.ReadAsync()) ids.Add(reader.GetString(0));
        }
        Assert.NotEmpty(ids);
        var expected = isStudio ? await StudioMigrationsAsync(connectionString) : await ErpMigrationsAsync(connectionString);
        Assert.NotEmpty(expected);
        Assert.Equal(expected, ids);
        var read = await Scalar(connection, "SELECT Resource FROM dbo.AuditEvents WHERE TenantId=@t AND Action=N'qa.physical-pair';", ("@t", tenant));
        Assert.Equal(sentinel, read);
        return new(tenant, false, sentinel, ids.ToArray());
    }
    private static async Task<string[]> StudioMigrationsAsync(string cs)
    {
        await using var db = new AIStudioDbContext(new DbContextOptionsBuilder<AIStudioDbContext>().UseSqlServer(cs).Options);
        return db.Database.GetMigrations().OrderBy(x => x, StringComparer.Ordinal).ToArray();
    }
    private static async Task<string[]> ErpMigrationsAsync(string cs)
    {
        await using var db = new TenantDbContext(new DbContextOptionsBuilder<TenantDbContext>().UseSqlServer(cs).Options);
        return db.Database.GetMigrations().OrderBy(x => x, StringComparer.Ordinal).ToArray();
    }

    private static async Task<SqlConnection> ProbeRuntimeAsync(OwnedCredentialPort store, string root, Guid tenant,
        TenantSqlDatabaseComponent component, string own, string sibling, string platform)
    {
        var credential = await store.ReadAsync(tenant, component, TenantSqlCredentialPath.ForTenant(tenant, component));
        Assert.Equal(own, credential.DatabaseName);
        var cs = TenantDatabaseRouting.BuildComponentConnectionString(root, tenant, component, credential);
        foreach (var blocked in new[] { sibling, platform })
        {
            await using var foreign = new SqlConnection(new SqlConnectionStringBuilder(cs) { InitialCatalog = blocked }.ConnectionString);
            var ex = await Assert.ThrowsAsync<SqlException>(() => foreign.OpenAsync());
            Assert.Contains(ex.Number, new[] { 229, 916, 4060 });
        }
        var conn = new SqlConnection(cs);
        await conn.OpenAsync();
        Assert.Equal(own, await Scalar(conn, "SELECT DB_NAME();"));
        await Run(conn, "SET NOCOUNT ON;");
        return conn;
    }

    private static async Task RestoreAsync(SqlConnection master, Func<string,string> at, string root, string from, Guid tenant,
        bool studio, string sentinel, Shape expected)
    {
        var id = Guid.NewGuid().ToString("N"); var clone = "NxProvPairRestore_" + id;
        var bak = Path.Combine(root, clone + ".bak"); var mdf = Path.Combine(root, clone + ".mdf"); var ldf = Path.Combine(root, clone + ".ldf");
        Assert.All(new[] { bak, mdf, ldf }, x => Assert.False(File.Exists(x)));
        Assert.Null(await Scalar(master, "SELECT DB_ID(@name);", ("@name", clone)));
        try
        {
            var data = (string)(await Scalar(master, "SELECT name FROM sys.master_files WHERE database_id=DB_ID(@name) AND type=0;", ("@name", from)))!;
            var log = (string)(await Scalar(master, "SELECT name FROM sys.master_files WHERE database_id=DB_ID(@name) AND type=1;", ("@name", from)))!;
            await Run(master, $"BACKUP DATABASE {Id(from)} TO DISK=@file WITH COPY_ONLY,CHECKSUM,INIT;", ("@file", bak));
            await Run(master, "RESTORE VERIFYONLY FROM DISK=@file WITH CHECKSUM;", ("@file", bak));
            string digest;
            await using (var stream = File.OpenRead(bak)) digest = Convert.ToHexString(await SHA256.HashDataAsync(stream));
            await Run(master, $"RESTORE DATABASE {Id(clone)} FROM DISK=@file WITH CHECKSUM,MOVE {Lit(data)} TO {Lit(mdf)},MOVE {Lit(log)} TO {Lit(ldf)};", ("@file", bak));
            await Run(master, $"DBCC CHECKDB ({Lit(clone)}) WITH NO_INFOMSGS;");
            var read = await PairShapeAsync(at(clone), tenant, studio, sentinel);
            Assert.Equal((expected.Tenant, expected.Active, expected.Sentinel), (read.Tenant, read.Active, read.Sentinel));
            Assert.Equal(expected.Migrations, read.Migrations);
            Console.WriteLine($"{(studio ? "STUDIO" : "ERP")}_PAIRED_RESTORE_CHECKSUM_SHA256={digest};ROWS=1;MIGRATIONS={read.Migrations.Length}");
        }
        finally
        {
            await DropOwnedAsync(master, clone);
            if (File.Exists(bak)) File.Delete(bak);
            Assert.False(File.Exists(mdf)); Assert.False(File.Exists(ldf));
        }
    }

    private static async Task DropOwnedAsync(SqlConnection master, string db)
    {
        Assert.Equal("master", master.Database);
        Assert.Matches("^(AIERPPlatform|AIERPTenant_[a-f0-9]{32}|AIERPStudio_[a-f0-9]{32}|NxProvPairRestore_[a-f0-9]{32})$", db);
        await Run(master, $"IF DB_ID(@db) IS NOT NULL BEGIN ALTER DATABASE {Id(db)} SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE {Id(db)}; END;", ("@db", db));
    }
    private static async Task Eventually(Func<Task<bool>> condition, CancellationToken ct)
    {
        while (!await condition()) await Task.Delay(450, ct);
    }
    private static string Id(string value) => "[" + value.Replace("]", "]]", StringComparison.Ordinal) + "]";
    private static string Lit(string value) => "N'" + value.Replace("'", "''", StringComparison.Ordinal) + "'";
    private static bool IsOwnedInstance(string? value) => value != null && Regex.IsMatch(value, "^NxProvPairQA[a-f0-9]{10}$", RegexOptions.IgnoreCase);
    private static async Task Run(SqlConnection connection, string sql, params (string, object)[] parameters)
    {
        await using var command = connection.CreateCommand(); command.CommandTimeout = 90; command.CommandText = sql;
        foreach (var (k,v) in parameters) command.Parameters.AddWithValue(k,v);
        await command.ExecuteNonQueryAsync();
    }
    private static async Task<object?> Scalar(SqlConnection connection, string sql, params (string, object)[] parameters)
    {
        await using var command = connection.CreateCommand(); command.CommandTimeout = 45; command.CommandText = sql;
        foreach (var (k,v) in parameters) command.Parameters.AddWithValue(k,v);
        var result = await command.ExecuteScalarAsync();
        return result == DBNull.Value ? null : result;
    }
    private sealed class OwnedCredentialPort(Guid tenant) : ITenantSqlCredentialReader, ITenantSqlCredentialWriter
    {
        private readonly ConcurrentDictionary<TenantSqlDatabaseComponent, TenantSqlCredential> _entries = new();
        private int _studioWritesFailed;
        public int FailedStudioWriteCount => _studioWritesFailed;
        public Task WriteAsync(Guid tenantId, TenantSqlDatabaseComponent component, TenantSqlCredential credential, CancellationToken ct = default)
        {
            ct.ThrowIfCancellationRequested();
            if (tenantId != tenant || credential.DatabaseName != TenantSqlCredentialPath.DatabaseName(tenant, component))
                throw new InvalidOperationException("Fixture identity mismatch.");
            if (component == TenantSqlDatabaseComponent.AiStudio && Interlocked.CompareExchange(ref _studioWritesFailed, 1, 0) == 0)
                throw new InvalidOperationException("Injected isolated Studio credential-port failure.");
            _entries[component] = credential;
            return Task.CompletedTask;
        }
        public Task<TenantSqlCredential> ReadAsync(Guid tenantId, TenantSqlDatabaseComponent component, string secretReference, CancellationToken ct = default)
        {
            ct.ThrowIfCancellationRequested();
            if (tenantId != tenant || secretReference != TenantSqlCredentialPath.ForTenant(tenant, component) || !_entries.TryGetValue(component, out var c))
                throw new InvalidOperationException("Fixture credential absent or wrong identity.");
            return Task.FromResult(c);
        }
    }
    private sealed class SanitizedWorkerLogger : ILogger<TenantProvisioningWorker>
    {
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel level) => level >= LogLevel.Error;
        public void Log<TState>(LogLevel level, EventId id, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
        {
            if (!IsEnabled(level)) return;
            // Actual worker messages contain only job/type/SQL number/line; never render an exception or credential.
            Console.WriteLine(formatter(state, null));
        }
    }
}
