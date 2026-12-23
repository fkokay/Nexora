# Tenant provisioning SQL boundary (SQL Server 2022)

`Install-TenantProvisioningBoundary.sql` installs three signed procedures in
`master` for the Worker. Run it with `sqlcmd` as a DBA after the platform
migrations are current and `AIERPPlatform` is online. Do not run it against a
production server until it has been reviewed and exercised in an isolated SQL
Server 2022 instance.

The only SQLCMD substitution is the existing server principal name:

```powershell
sqlcmd -S <server> -E -d master -v TenantProvisioningLoginName="<worker-login>" -i .\deploy\sql\Install-TenantProvisioningBoundary.sql
```

The script requires a pre-created/openable `master` database master key. Have
the DBA provision that key from the organization’s secret manager before the
script runs. No key or login password belongs in this repository or the
SQLCMD command line. On first install, the script transfers only the signer’s
public certificate in-memory from `master` to `AIERPPlatform`; it does not use
a host-specific filesystem path. The certificate private key stays in
`master`.

The signer certificate login receives only `CREATE ANY DATABASE`,
`ALTER ANY LOGIN` and `ALTER` on the server role `NexoraTenantQueryLogins`; a
certificate user in `master` (`NexoraTenantProvisioningSignerMasterUser`)
receives only `ALTER ANY USER` and `ALTER` on the `master` role
`NexoraTenantQueryUsers` (errors `51009`/`51049` stop the install if either
holds more). A matching certificate user in `AIERPPlatform` has `SELECT`
only on `Tenants`, `TenantProvisioningJobs`, `TenantDatabaseCatalog`, and
`DatabaseSeparationComponentStates`, the exact tables read by the state gates.
The Worker receives `EXECUTE` only on the three procedures in `master` and read-only `VIEW DEFINITION` on the one named signer certificate for cryptographic readiness verification; it is
not made `dbcreator`, `securityadmin`, `db_owner`, or `sysadmin`. The Worker
still needs separately reviewed, narrow permissions for its ordinary
`AIERPPlatform` provisioning job/catalog updates and tenant migrations. This
script deliberately does not grant those unrelated permissions.

The Docker Compose Worker runs as UID/GID `1654:1654`. Windows host ACLs on
file-backed Compose secrets do not necessarily grant that Linux identity read
access. The `tenant-provisioning-secrets-init` service therefore reads the
host-mounted files as a constrained, one-shot root helper, copies them into a
Docker-managed volume, and changes each file to owner `1654:1654`, mode `0440`
(directory `0550`). The Worker mounts only that volume read-only and stays
non-root. The helper fails closed if any source is missing or empty. When a
source secret is rotated, recreate the helper and Worker so the volume is
refreshed; do not edit the volume contents from the running Worker.

## Gate and contract

The SQL procedure contract uses component values `1 = ERP`, `2 = AIStudio`.
`NexoraEnsureTenantSqlLogin` additionally accepts `3 = ERP query read` and
`4 = ERP query write` (logins `aierp_tr_<guidN>` / `aierp_tw_<guidN>`, both on
the canonical ERP database `AIERPTenant_<guidN>`); they follow the same state
gates as component 1. `NexoraEnsureTenantDatabase` and
`NexoraTenantDatabaseExists` accept only 1/2.

Query logins are hardened by the procedure itself on every create and password
rotation: the login is added to the server role `NexoraTenantQueryLogins`
(which carries `DENY VIEW ANY DATABASE`) and gets a `master` user in the role
`NexoraTenantQueryUsers` (which carries `DENY EXECUTE` on `xp_dirtree`,
`xp_fileexist`, `xp_subdirs`). The install script creates both roles and
their DENYs, and refuses roles that hold grants or memberships (`51044`–`51047`).
A `master` user with the login's name but another SID stops the procedure with
`51027`. No DBA step is needed per new tenant.

**REQUIRED pre-deploy:** reinstall this boundary script **before** deploying the
Worker build that creates query logins. That Worker calls component 3/4 during every
new-tenant provisioning and every migration-only retry; an older installed boundary
rejects them with `51020` and every such job fails.

After upgrading, re-run
`Install-TenantProvisioningBoundary.sql`: it re-signs every procedure after
`CREATE OR ALTER`, which is required because altering a procedure drops its
signature.
The current C# enum is zero-based (`Erp = 0`, `AiStudio = 1`), so the application
adapter must map explicitly (`(byte)component + 1`) when invoking these SQL
procedures. The procedures derive the only
valid database/login names from the tenant GUID (`AIERPTenant_<guidN>`,
`AIERPStudio_<guidN>`, `aierp_t_<guidN>`, `aierp_s_<guidN>`). The caller cannot
choose names, catalog states, or job identifiers. Database creation always
requires an existing inactive tenant and a `Running` (`2`), unexpired
provisioning job.
ERP operations additionally require that tenant’s canonical ERP catalog row
to be `Copying` (`2`) when the database is absent; an existing canonical DB
may be retried when its row has advanced to `Ready` (`3`). AIStudio operations
require the ERP row `Ready` (`3`) and the
`DatabaseSeparationComponentStates` row `AIStudio:<guidN>` to be `Copying`
(`2`) while absent, or `Ready` (`3`) when the canonical Studio database is
already present. This allows crash retries without creating a database from a
Ready row that has no corresponding database. These state values match the
current C# enum mappings.

The procedures are:

- `master.dbo.NexoraEnsureTenantDatabase(@TenantId, @Component)`
- `master.dbo.NexoraEnsureTenantSqlLogin(@TenantId, @Component, @Password)`
- `master.dbo.NexoraTenantDatabaseExists(@TenantId, @Component)` (one bit result)

The read-only existence procedure also permits checks for an active tenant
when its canonical catalog row is `Ready` and the database is present. This is
needed for the maintenance credential cutover and does not grant database
creation. The login procedure permits password rotation for the canonical
login of an active tenant only when its canonical database is already present
and its catalog row is `Ready`; for inactive tenants it continues to require a
live provisioning lease and the component state gate. Run credential cutover
only while API, AI Service, and tenant-aware workers are stopped. The login
procedure requires the canonical database to exist and resets that canonical
login’s password and default database. Avoid SQL tracing/auditing configurations that capture
procedure parameter values; the password is needed to issue SQL Server’s
`CREATE LOGIN`/`ALTER LOGIN` statement.

## Re-signing and rollout

`CREATE OR ALTER` changes a module signature, so the script drops any previous
signature from each procedure and signs it again with the existing certificate.
It never drops/recreates the certificate, certificate login, or certificate
user. Keep the master certificate backed up securely according to DBA policy;
the exported `.cer` is public material only. During later script runs, the
existing Platform certificate prevents another public-cert export/import.

This SQL boundary alone does not change the current C# provisioner. Application
deployment must call these exact procedures and remove direct `CREATE
DATABASE`, `CREATE LOGIN`, and `ALTER LOGIN` calls before the Worker’s broad
server permissions are removed. This script does not test or mutate a live
database. Validate ownership/default access for newly created databases,
tenant migrations, retries, expired leases, active tenants, and both component
paths in a disposable SQL Server environment before rollout.

### Signed canonical login attestation for the Worker

The signed login procedure keeps tenant ID, component and password and accepts an optional @ReturnCanonicalSid flag, default off. After the existing canonical database, state, lease and privilege checks, it additionally returns on request the exact 16-byte SQL-login SID for that already-validated canonical principal. For an inactive company the attest request also names the exact claimed job ID and lease owner; a valid lease for a different job or owner does not certify the request. The Worker requires that attestation before assigning application roles and compares it with the database user's SID; it does not receive a server-wide metadata grant. A missing or wrong SID fails closed (including on retry). The independent privileged DBA grant script still reads its own server metadata under its existing privileges.

Existing invocations are unchanged because the optional flag defaults off; old callers remain compatible with the boundary script (the old Worker's existing-principal visibility issue is not thereby fixed). Any future approved rollout must install and verify the signed boundary first, then start the matching Worker, and confirm the disposable real SQL/Vault acceptance before authorizing a persistent change. A new Worker asks for the named flag; an old procedure rejects the unknown parameter before changing the password, and a missing or malformed returned attestation fails closed; do not work around this with broader grants. This note does not authorize production SQL installation.

### Queue startup and rollback gate (signed-boundary revision)

The hosted Worker validates the boundary with its own dedicated SQL login
**before every claim**, including reclaiming expired jobs. It verifies the
signer's metadata and SQL engine signature validity for all three procedures,
the exact expected argument types and lengths (including the optional signed
canonical SID, job ID and lease owner arguments), EXECUTE permission, and lack
of the prohibited effective server privileges. Invalid/missing signatures, an
older signed ABI, denied metadata, or prohibited privileges leave the queue
untouched, including attempt counts and existing leases. A warning is logged
without credentials or SQL parameters. The check does not auto-install SQL,
rotate credentials, change a tenant state or imply a verified runtime provider.

Rollout order (separate reviewed maintenance, not an automatic migration):

1. Stop the provisioning Worker and all maintenance credential jobs; confirm no
   in-flight lease/retry is writing. Record exact prior Worker image, reviewed
   DBA boundary script hash, and authorized database backup/restore proof.
   Do not proceed with an interrupted provisioning job or unknown lease state.
2. DBA installs the **matching** boundary from the reviewed artifact and verifies
   all signatures. The new grant is only VIEW DEFINITION on the named
   certificate, required by SQL Server's signature validator. It grants no
   private-key control, server-level metadata, signing permission or extra
   execution right. No broader fallback is allowed.
3. As the DBA, use this **read-only** check in master and independently compare
   the signer and procedure hashes against the approved isolated installation:

   ```sql
   USE [master];
   DECLARE @thumb varbinary(20) =
       (SELECT thumbprint FROM sys.certificates WHERE name=N'NexoraTenantProvisioningSigner');
   SELECT p.name, IS_OBJECTSIGNED('OBJECT',p.object_id,'certificate',@thumb) AS SignatureValid,
       CONVERT(varchar(64),HASHBYTES('SHA2_256',
           CONVERT(varbinary(max),OBJECT_DEFINITION(p.object_id))),2) AS ModuleSha256
   FROM sys.procedures p
   WHERE schema_id=SCHEMA_ID(N'dbo') AND p.name IN
       (N'NexoraEnsureTenantDatabase',N'NexoraEnsureTenantSqlLogin',N'NexoraTenantDatabaseExists')
   ORDER BY p.name;
   ```

   Require three rows, each SignatureValid=1, and all three artifact fingerprints
   matching the approved installation; check the exact approved Worker grants and
   the same signer in Platform. A valid signature alone does not prove that a
   different DBA-authored definition is the reviewed release.
4. Start the matching Worker only after successful signed SQL and provider/Vault
   preflight. Use a separately approved synthetic target and exact timestamped
   readback, not real tenant provisioning for a smoke test. A recurring
   readiness warning means stop the Worker and investigate; never broaden
   permissions to make it pass. No legal activation is implied.
5. If a rollback is required, stop the new Worker first. Prefer the reviewed
   previous Worker with the forward-compatible new SQL procedure signatures in
   place, subject to its known retry limitations and separate acceptance.
   Do not automatically reinstall an older DBA script: it may reject the new
   narrow certificate metadata grant or remove the new ABI. Restore the reviewed
   boundary and certificate only through the separately approved DBA procedure,
   then repeat signature/least privilege/credential/readback checks before
   starting the selected compatible Worker. Never restore or activate a real
   company simply because a synthetic test was green.

Actual SQL signature validation uses Microsoft SQL Server's documented
IS_OBJECTSIGNED function and certificate-scoped VIEW DEFINITION permission:
https://learn.microsoft.com/sql/t-sql/functions/is-objectsigned-transact-sql .

The isolated startup guard acceptance tests confirm queue preservation; they
do not verify production certificate custody, production Vault TLS/identity,
actual server configuration, or an authorized production activation window.
Those remain separate deployment prerequisites.

This narrow Worker release is based on the approved ERP Web/API #443 source tree and deliberately excludes every fiscal-year successor migration, hold schema and legal activation path. Ordinary company activation after both databases are Ready remains the baseline behavior; held-fiscal development requires a separate release and authorization.
