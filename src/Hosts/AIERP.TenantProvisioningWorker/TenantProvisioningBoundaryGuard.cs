using Microsoft.Data.SqlClient;

/// <summary>
/// Fail closed before claiming jobs if the installed DBA boundary is incompatible.
/// All checks are read-only; a stopped-worker maintenance window is still required
/// for a DBA to alter and re-sign procedures.
/// </summary>
public static class TenantProvisioningBoundaryGuard
{
    public static async Task AssertReadyAsync(string platformConnection, CancellationToken cancellationToken)
    {
        var master = new SqlConnectionStringBuilder(platformConnection) { InitialCatalog = "master" };
        await using var connection = new SqlConnection(master.ConnectionString);
        await connection.OpenAsync(cancellationToken);
        await using var command = connection.CreateCommand();
        command.CommandTimeout = 10;
        command.CommandText = """
            DECLARE @signer varbinary(20) =
                (SELECT thumbprint FROM sys.certificates WHERE name=N'NexoraTenantProvisioningSigner');
            DECLARE @procedures TABLE ([Name] sysname NOT NULL, [Id] int NULL);
            INSERT INTO @procedures ([Name], [Id]) VALUES
                (N'dbo.NexoraEnsureTenantDatabase', OBJECT_ID(N'dbo.NexoraEnsureTenantDatabase', N'P')),
                (N'dbo.NexoraEnsureTenantSqlLogin', OBJECT_ID(N'dbo.NexoraEnsureTenantSqlLogin', N'P')),
                (N'dbo.NexoraTenantDatabaseExists', OBJECT_ID(N'dbo.NexoraTenantDatabaseExists', N'P'));
            DECLARE @loginId int = OBJECT_ID(N'dbo.NexoraEnsureTenantSqlLogin',N'P');
            DECLARE @expected TABLE ([name] sysname NOT NULL, [type] sysname NOT NULL, [length] smallint NOT NULL);
            INSERT INTO @expected VALUES
                (N'@TenantId',N'uniqueidentifier',16),(N'@Component',N'tinyint',1),
                (N'@Password',N'nvarchar',1024),(N'@ReturnCanonicalSid',N'bit',1),
                (N'@ProvisioningJobId',N'uniqueidentifier',16),(N'@LeaseOwner',N'nvarchar',200);
            SELECT CONVERT(bit, CASE
                WHEN @signer IS NULL THEN 0
                WHEN ISNULL(IS_SRVROLEMEMBER(N'sysadmin'),1)<>0
                  OR ISNULL(IS_SRVROLEMEMBER(N'securityadmin'),1)<>0
                  OR ISNULL(IS_SRVROLEMEMBER(N'dbcreator'),1)<>0
                  OR ISNULL(HAS_PERMS_BY_NAME(NULL,NULL,N'CREATE ANY DATABASE'),1)<>0
                  OR ISNULL(HAS_PERMS_BY_NAME(NULL,NULL,N'ALTER ANY LOGIN'),1)<>0
                  OR ISNULL(HAS_PERMS_BY_NAME(NULL,NULL,N'CONTROL SERVER'),1)<>0 THEN 0
                WHEN EXISTS (SELECT 1 FROM @procedures
                    WHERE [Id] IS NULL
                    OR ISNULL(HAS_PERMS_BY_NAME([Name],N'OBJECT',N'EXECUTE'),0)<>1
                    OR ISNULL(IS_OBJECTSIGNED(N'OBJECT',[Id],N'certificate',@signer),0)<>1) THEN 0
                WHEN (SELECT COUNT(*) FROM sys.parameters WHERE object_id=@loginId)<>6 THEN 0
                WHEN EXISTS (SELECT 1 FROM @expected e WHERE NOT EXISTS (
                    SELECT 1 FROM sys.parameters p JOIN sys.types t ON p.user_type_id=t.user_type_id
                    WHERE p.object_id=@loginId AND p.name=e.name AND t.name=e.type
                    AND p.max_length=e.length AND p.is_output=0 AND t.is_user_defined=0)) THEN 0
                WHEN EXISTS (SELECT 1 FROM @procedures s WHERE s.[Id]<>@loginId AND
                    ((SELECT COUNT(*) FROM sys.parameters WHERE object_id=s.[Id])<>2
                     OR NOT EXISTS (SELECT 1 FROM sys.parameters WHERE object_id=s.[Id] AND name=N'@TenantId' AND system_type_id=36 AND max_length=16 AND is_output=0)
                     OR NOT EXISTS (SELECT 1 FROM sys.parameters WHERE object_id=s.[Id] AND name=N'@Component' AND system_type_id=48 AND max_length=1 AND is_output=0))) THEN 0
                ELSE 1 END);
            """;
        if (await command.ExecuteScalarAsync(cancellationToken) is not true)
            throw new TenantProvisioningBoundaryNotReadyException();
    }
}

public sealed class TenantProvisioningBoundaryNotReadyException()
    : InvalidOperationException("Tenant provisioning signed SQL boundary is not ready; no job was claimed.");
