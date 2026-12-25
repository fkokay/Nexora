import React, { useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";
import { ActionBarSlot } from "./action-bar/ActionBarSlot";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import { AccessMembersPanel } from "./access-control/components/AccessMembersPanel";
import { PermissionRuleForm } from "./access-control/components/PermissionRuleForm";
import { PermissionRulesPanel } from "./access-control/components/PermissionRulesPanel";
import { api } from "./erpApi";
import type * as AppTypes from "./erp-types";
import { confirmDialog } from "./confirmDialog";
type PermissionDefinition = AppTypes.PermissionDefinition;
type PermissionMember = AppTypes.PermissionMember;
type PermissionRule = AppTypes.PermissionRule;

export function AccessControlPage({
  token,
  section = "all",
  embedded = false,
}: {
  token: string;
  section?: "all" | "members" | "policies";
  embedded?: boolean;
}) {
  const attributes = [
    "subject.userId",
    "subject.role",
    "resource.type",
    "resource.tenantId",
    "request.method",
    "request.action",
    "resource.route.id",
    "resource.route.projectId",
    "resource.route.requestId",
    "resource.route.workspaceRequestId",
    "resource.route.invoiceId",
    "resource.route.candidateId",
    "resource.route.deploymentId",
    "resource.route.packageId",
    "resource.route.approvalId",
    "resource.route.conversationId",
    "resource.route.planId",
    "resource.route.changeId",
    "resource.route.memberId",
    "resource.route.versionId",
    "resource.route.orderId",
    "resource.route.receiptId",
    "resource.route.moduleCode",
    "resource.route.menuEntryCode",
  ];
  const [definitions, setDefinitions] = useState<PermissionDefinition[]>([]),
    [members, setMembers] = useState<PermissionMember[]>([]),
    [rules, setRules] = useState<PermissionRule[]>([]);
  const [permissionCode, setPermissionCode] = useState(""),
    [subjectType, setSubjectType] = useState<"Role" | "User">("Role"),
    [subjectRole, setSubjectRole] = useState("TenantUser"),
    [subjectUserId, setSubjectUserId] = useState("");
  const [effect, setEffect] = useState<"Allow" | "Deny">("Allow"),
    [attributeName, setAttributeName] = useState(""),
    [operator, setOperator] = useState<"Equals" | "NotEquals" | "In">("Equals"),
    [attributeValue, setAttributeValue] = useState(""),
    [filter, setFilter] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [selectedRuleId, setSelectedRuleId] = useState<string | null>(null),
    [selectedMemberId, setSelectedMemberId] = useState<string | null>(null),
    [createMemberOpen, setCreateMemberOpen] = useState(false),
    [createPolicyOpen, setCreatePolicyOpen] = useState(false);
  const [candidateEmail, setCandidateEmail] = useState(""),
    [candidate, setCandidate] = useState<PermissionMember | null>(null),
    [memberRole, setMemberRole] = useState("TenantUser");
  const [newMemberEmail, setNewMemberEmail] = useState(""),
    [newMemberName, setNewMemberName] = useState(""),
    [temporaryPassword, setTemporaryPassword] = useState("");
  const [refreshing, setRefreshing] = useState(true);
  const activeRefresh = useRef<symbol | null>(null);
  async function load(isCurrent: () => boolean = () => true) {
    const results = await Promise.allSettled([
      api<PermissionDefinition[]>("/api/access-control/permissions", token),
      api<PermissionMember[]>("/api/access-control/members", token),
      api<PermissionRule[]>("/api/access-control/rules", token),
    ]);
    if (!isCurrent()) return;
    const failures: string[] = [];
    const [catalogResult, membersResult, rulesResult] = results;
    if (catalogResult.status === "fulfilled") {
      const catalog = catalogResult.value;
      setDefinitions(catalog);
      if (!permissionCode && catalog.length) setPermissionCode(catalog[0].code);
    } else
      failures.push(
        `İzin kataloğu: ${catalogResult.reason instanceof Error ? catalogResult.reason.message : "yüklenemedi"}`,
      );
    if (membersResult.status === "fulfilled") {
      const tenantMembers = membersResult.value;
      setMembers(tenantMembers);
      const roles = [
        ...new Set(
          tenantMembers.map((x) => x.role).filter((x) => x !== "TenantAdmin"),
        ),
      ];
      if (roles.length && !roles.includes(subjectRole))
        setSubjectRole(roles[0]);
      if (!subjectUserId)
        setSubjectUserId(
          tenantMembers.find((x) => x.role !== "TenantAdmin")?.userId || "",
        );
    } else
      failures.push(
        `Firma üyeleri: ${membersResult.reason instanceof Error ? membersResult.reason.message : "yüklenemedi"}`,
      );
    if (rulesResult.status === "fulfilled") setRules(rulesResult.value);
    else
      failures.push(
        `Politika kuralları: ${rulesResult.reason instanceof Error ? rulesResult.reason.message : "yüklenemedi"}`,
      );
    setError(failures.join(" · "));
  }
  async function refreshAccessLists() {
    if (activeRefresh.current) return;
    const request = Symbol();
    activeRefresh.current = request;
    setRefreshing(true);
    try {
      await load(() => activeRefresh.current === request);
    } catch (e) {
      if (activeRefresh.current === request) setError((e as Error).message);
    } finally {
      if (activeRefresh.current === request) {
        activeRefresh.current = null;
        setRefreshing(false);
      }
    }
  }
  useEffect(() => {
    void refreshAccessLists();
    return () => { activeRefresh.current = null; };
  }, [token]);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("/api/access-control/rules", token, {
        method: "POST",
        body: JSON.stringify({
          subjectType,
          subjectRole: subjectType === "Role" ? subjectRole : null,
          subjectUserId: subjectType === "User" ? subjectUserId : null,
          permissionCode,
          effect,
          resourceType: null,
          attributeName: attributeName || null,
          attributeOperator: attributeName ? operator : null,
          attributeValue: attributeName ? attributeValue : null,
        }),
      });
      setNotice("İzin politikası kaydedildi.");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(rule: PermissionRule) {
    if (
      !(await confirmDialog({
        title: "İzin kuralı silinsin mi?",
        message: `${rule.permissionCode} · ${rule.effect} kuralı silinecek.`,
        tone: "danger",
        confirmLabel: "Sil",
      }))
    )
      return;
    setBusy(true);
    setError("");
    try {
      await api(`/api/access-control/rules/${rule.id}`, token, {
        method: "DELETE",
      });
      setRules((items) => items.filter((item) => item.id !== rule.id));
      setNotice("İzin politikası silindi.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function findMember(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    setCandidate(null);
    try {
      setCandidate(
        await api<PermissionMember>(
          `/api/access-control/members/candidate?email=${encodeURIComponent(candidateEmail.trim())}`,
          token,
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function createMemberAccount(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await api<PermissionMember>(
        "/api/access-control/members/create-account",
        token,
        {
          method: "POST",
          body: JSON.stringify({
            email: newMemberEmail,
            displayName: newMemberName,
            temporaryPassword,
            role: memberRole,
          }),
        },
      );
      setMembers((current) => [...current, created]);
      setSelectedMemberId(created.userId);
      setNewMemberEmail("");
      setNewMemberName("");
      setTemporaryPassword("");
      setNotice(
        `Hesap ve firma üyeliği oluşturuldu. Geçici parolayı kullanıcıya güvenli kanaldan iletin.`,
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function addMember() {
    if (!candidate) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(`/api/access-control/members`, token, {
        method: "POST",
        body: JSON.stringify({ userId: candidate.userId, role: memberRole }),
      });
      setCandidate(null);
      setCandidateEmail("");
      setNotice(
        "Firma üyesi eklendi. Lisans kullanıcı sınırı sunucuda kontrol edildi.",
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function changeMemberRole(member: PermissionMember, role: string) {
    if (member.role === role) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = await api<PermissionMember>(
        `/api/access-control/members/${member.userId}`,
        token,
        { method: "PUT", body: JSON.stringify({ role }) },
      );
      setMembers((items) =>
        items.map((item) => (item.userId === member.userId ? updated : item)),
      );
      setNotice(`${member.displayName} rolü güncellendi.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function removeMember(member: PermissionMember) {
    if (
      !(await confirmDialog({
        title: "Kullanıcı firmadan çıkarılsın mı?",
        message: `${member.displayName} (${member.email}) bu firmadan çıkarılacak.`,
        tone: "danger",
        confirmLabel: "Firmadan çıkar",
      }))
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(`/api/access-control/members/${member.userId}`, token, {
        method: "DELETE",
      });
      setMembers((items) =>
        items.filter((item) => item.userId !== member.userId),
      );
      setNotice("Üyelik kaldırıldı.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const visibleRules = rules.filter((rule) =>
    `${rule.permissionCode} ${rule.subjectRole || rule.subjectDisplayName || ""} ${rule.effect} ${rule.attributeName || ""} ${rule.attributeValue || ""}`
      .toLocaleLowerCase("tr")
      .includes(filter.toLocaleLowerCase("tr")),
  );
  const isCompensationPermission =
      definitions.find((definition) => definition.code === permissionCode)
        ?.resourceType === "erp.payroll-compensation",
    roles = isCompensationPermission
      ? ["TenantUser", "TenantAdmin"]
      : ["TenantUser"],
    selectableMembers = members.filter(
      (x) => x.role !== "TenantAdmin" || isCompensationPermission,
    );
  const selectedRule =
      visibleRules.find((rule) => rule.id === selectedRuleId) ??
      visibleRules[0] ??
      null,
    selectedMember =
      members.find((member) => member.userId === selectedMemberId) ??
      members[0] ??
      null;
  return (
    <div className={`access-control-page${embedded ? " is-embedded" : ""}`}>
      <PageCommandsSlot commands={{ refresh: {
        run: refreshAccessLists,
        disabledReason: refreshing || busy ? "İşlem sürüyor…" : undefined,
      } }} />
      {embedded ? section === "members" ? null : <div className="access-embedded-actions"><ActionBarSlot /></div> : <ListPageHeader
        title={section === "members" ? "Kullanıcılar ve yetkiler" : "İzin politikaları"}
        count={section === "members" ? members.length : rules.length}
        countLabel={section === "members" ? "üye" : "politika"}
        titleAside={<span className="access-page-scope"><ShieldCheck size={14} /> Firma erişim yönetimi</span>}
      />}
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
      {(section === "all" || section === "members") && <AccessMembersPanel
        embeddedActions={embedded && section === "members" ? <ActionBarSlot /> : undefined}
        members={members}
        selectedMember={selectedMember}
        candidate={candidate}
        candidateEmail={candidateEmail}
        setCandidateEmail={setCandidateEmail}
        memberRole={memberRole}
        setMemberRole={setMemberRole}
        newMemberEmail={newMemberEmail}
        setNewMemberEmail={setNewMemberEmail}
        newMemberName={newMemberName}
        setNewMemberName={setNewMemberName}
        temporaryPassword={temporaryPassword}
        setTemporaryPassword={setTemporaryPassword}
        busy={busy}
        findMember={findMember}
        createMemberAccount={createMemberAccount}
        addMember={addMember}
        changeMemberRole={changeMemberRole}
        removeMember={removeMember}
        selectMember={setSelectedMemberId}
        createMemberOpen={createMemberOpen}
        onOpenCreateMember={() => setCreateMemberOpen(true)}
        onCloseCreateMember={() => setCreateMemberOpen(false)}
      />}
      {createPolicyOpen && (section === "all" || section === "policies") && <PermissionRuleForm
        attributes={attributes}
        definitions={definitions}
        members={members}
        selectableMembers={selectableMembers}
        roles={roles}
        permissionCode={permissionCode}
        setPermissionCode={setPermissionCode}
        subjectType={subjectType}
        setSubjectType={setSubjectType}
        subjectRole={subjectRole}
        setSubjectRole={setSubjectRole}
        subjectUserId={subjectUserId}
        setSubjectUserId={setSubjectUserId}
        effect={effect}
        setEffect={setEffect}
        attributeName={attributeName}
        setAttributeName={setAttributeName}
        operator={operator}
        setOperator={setOperator}
        attributeValue={attributeValue}
        setAttributeValue={setAttributeValue}
        busy={busy}
        save={save}
        onClose={() => setCreatePolicyOpen(false)}
      />}
      {(section === "all" || section === "policies") && <PermissionRulesPanel
        rules={rules}
        visibleRules={visibleRules}
        selectedRule={selectedRule}
        definitions={definitions}
        filter={filter}
        setFilter={setFilter}
        busy={busy}
        setSelectedRuleId={setSelectedRuleId}
        remove={remove}
        onCreate={() => setCreatePolicyOpen(true)}
      />}
    </div>
  );
}
