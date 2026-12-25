import { Plus, Search, Trash2, Users } from "lucide-react";
import { useId, type FormEvent, type ReactNode } from "react";
import type { PermissionMember } from "../../erp-types";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";

import {
  RecordFormGroup,
  RecordFormPage,
  RequiredMark,
} from "../../record-form/RecordForm";
import "../../platform-record-forms.css";

const roleLabel = (role: string) => role === "TenantAdmin" ? "Firma yönetici" : role === "TenantDeveloper" ? "Uyarlama geliştirici" : "Firma kullanıcısı";

type Props = {
  members: PermissionMember[];
  selectedMember: PermissionMember | null;
  candidate: PermissionMember | null;
  candidateEmail: string;
  setCandidateEmail: (value: string) => void;
  memberRole: string;
  setMemberRole: (value: string) => void;
  newMemberEmail: string;
  setNewMemberEmail: (value: string) => void;
  newMemberName: string;
  setNewMemberName: (value: string) => void;
  temporaryPassword: string;
  setTemporaryPassword: (value: string) => void;
  busy: boolean;
  findMember: (event: FormEvent<HTMLFormElement>) => void;
  createMemberAccount: (event: FormEvent<HTMLFormElement>) => void;
  addMember: () => void;
  changeMemberRole: (member: PermissionMember, role: string) => void;
  removeMember: (member: PermissionMember) => void;
  selectMember: (userId: string) => void;
  createMemberOpen: boolean;
  onOpenCreateMember: () => void;
  onCloseCreateMember: () => void;
  embeddedActions?: ReactNode;
};

export function AccessMembersPanel(props: Props) {
  const {
    members,
    selectedMember,
    candidate,
    candidateEmail,
    setCandidateEmail,
    memberRole,
    setMemberRole,
    newMemberEmail,
    setNewMemberEmail,
    newMemberName,
    setNewMemberName,
    temporaryPassword,
    setTemporaryPassword,
    busy,
    findMember,
    createMemberAccount,
    addMember,
    changeMemberRole,
    removeMember,
    selectMember,
    createMemberOpen,
    onOpenCreateMember,
    onCloseCreateMember,
    embeddedActions,
  } = props;
  const candidateInputId = useId();

  const createBlocked =
    !newMemberEmail.trim() ||
    !newMemberName.trim() ||
    temporaryPassword.length < 12;

  return (
    <section className="panel access-members-panel">
      <div className="panel-heading access-members-heading">
        <h2>Firma üyeleri</h2>
        <div className="access-member-heading-actions">
          {embeddedActions}
          <button type="button" className="primary access-member-create-trigger" onClick={onOpenCreateMember}>
            <Plus size={15} /> Kullanıcı ekle
          </button>
        </div>
      </div>
      <form
        className="access-member-search"
        onSubmit={(event) => void findMember(event)}
      >
        <label htmlFor={candidateInputId}>Mevcut platform kullanıcısını e-posta ile bul</label>
        <input
          id={candidateInputId}
          type="email"
          value={candidateEmail}
          onChange={(event) => setCandidateEmail(event.target.value)}
          maxLength={254}
          required
          placeholder="kullanici@firma.com"
          autoComplete="off"
        />
        <button className="secondary" aria-label={busy ? "Aranıyor…" : "Kullanıcıyı bul"} disabled={busy || !candidateEmail.trim()}>
          <Search size={15} />
          {busy ? "Aranıyor…" : "Bul"}
        </button>
      </form>
      <p className="access-member-policy-note">
        {members.length} üye · lisans kullanıcı sınırı ekleme sırasında
        doğrulanır. Son firma yöneticisi kaldırılamaz veya düşürülemez.
      </p>
      {candidate && (
        <div className="access-member-candidate">
          <div>
            <b>{candidate.displayName}</b>
            <small>{candidate.email}</small>
          </div>
          <label>
            Firma rolü
            <select
              value={memberRole}
              onChange={(event) => setMemberRole(event.target.value)}
            >
              <option value="TenantUser">Firma kullanıcısı</option>
              <option value="TenantDeveloper">Uyarlama geliştirici</option>
              <option value="TenantAdmin">Firma yönetici</option>
            </select>
          </label>
          <button
            className="primary"
            disabled={busy}
            onClick={() => void addMember()}
          >
            <Plus size={15} />
            Üyeliğe ekle
          </button>
        </div>
      )}
      {createMemberOpen && <RecordFormPage
        variant="dialog"
        className="prf-embedded prf-member access-member-create-panel"
        title="Yeni kullanıcı oluştur"
        mode="create"
        subtitle={`${newMemberEmail || "Yeni kullanıcı"} · ${roleLabel(memberRole)}`}
        busy={busy}
        saveLabel="Hesap ve üyelik oluştur"
        onSubmit={(event) => {
          if (createBlocked) {
            event.preventDefault();
            return;
          }
          void createMemberAccount(event as FormEvent<HTMLFormElement>);
        }}
        onCancel={onCloseCreateMember}
        asideMode="always"
        aside={<RecordDetailPanel
          ariaLabel="Yeni firma üyesi özeti"
          title={newMemberName || "Yeni firma üyesi"}
          kind="Platform hesabı ve firma üyeliği"
          metrics={[{ label: "Firma üyesi", value: members.length }]}
          facts={[
            { label: "E-posta", value: newMemberEmail },
            { label: "Firma rolü", value: roleLabel(memberRole) },
            { label: "Parola", value: temporaryPassword ? "Girildi" : "—" },
          ]}
          onClose={onCloseCreateMember}
          showClose={false}
        />}
        onReset={() => {
          setNewMemberEmail("");
          setNewMemberName("");
          setTemporaryPassword("");
        }}
        status={
          <>
            <span>Platform hesabı ve firma üyeliğini birlikte oluşturun.</span>
            <span className="rf-status-end">
              Parolayı kullanıcıya güvenli bir kanaldan iletin.
            </span>
          </>
        }
      >
        <RecordFormGroup title="Kullanıcı Kimliği" bodyClassName="rf-identity">
        <label>
          <span>Yeni kullanıcının e-postası <RequiredMark /></span>
          <input
            className="rf-must"
            type="email"
            value={newMemberEmail}
            onChange={(event) => setNewMemberEmail(event.target.value)}
            maxLength={254}
            required
            placeholder="kullanici@firma.com"
            autoComplete="off"
          />
        </label>
        <label>
          <span>Yeni kullanıcı adı <RequiredMark /></span>
          <input
            className="rf-must"
            value={newMemberName}
            onChange={(event) => setNewMemberName(event.target.value)}
            maxLength={160}
            required
            placeholder="Ad Soyad"
            autoComplete="off"
          />
        </label>
        <label>
          <span>Geçici parola <RequiredMark /></span>
          <input
            className="rf-must"
            type="password"
            value={temporaryPassword}
            onChange={(event) => setTemporaryPassword(event.target.value)}
            minLength={12}
            maxLength={256}
            required
            autoComplete="new-password"
            placeholder="En az 12 karakter"
          />
        </label>
        <label>
          Firma rolü
          <select
            value={memberRole}
            onChange={(event) => setMemberRole(event.target.value)}
          >
            <option value="TenantUser">Firma kullanıcısı</option>
            <option value="TenantDeveloper">Uyarlama geliştirici</option>
            <option value="TenantAdmin">Firma yönetici</option>
          </select>
        </label>
        </RecordFormGroup>
      </RecordFormPage>}
      <div className="access-members-workspace">
        <div className="access-member-list">
          {members.map((member) => (
            <article
              className={`access-member-row ${selectedMember?.userId === member.userId ? "security-selected-row" : ""}`}
              key={member.userId}
              onClick={() => selectMember(member.userId)}
            >
              <div className="access-member-identity">
                <span className="member-avatar">
                  <Users size={15} />
                </span>
                <span>
                  <b>{member.displayName}</b>
                  <small>{member.email}</small>
                </span>
              </div>
              <label className="access-member-role">
                Rol
                <select
                  aria-label={`${member.displayName} rolü`}
                  value={member.role}
                  disabled={busy}
                  onChange={(event) =>
                    void changeMemberRole(member, event.target.value)
                  }
                >
                  <option value="TenantUser">Firma kullanıcısı</option>
                  <option value="TenantDeveloper">Uyarlama geliştirici</option>
                  <option value="TenantAdmin">Firma yönetici</option>
                </select>
              </label>
              <button
                className="row-action danger-action"
                disabled={busy}
                onClick={() => void removeMember(member)}
              >
                <Trash2 size={14} />
                Firmadan çıkar
              </button>
            </article>
          ))}
          {members.length === 0 && (
            <div className="empty-small">Bu firmada üye yok.</div>
          )}
        </div>
        {selectedMember && (
            <RecordDetailPanel
              ariaLabel={"Firma \u00fcyesi ayr\u0131nt\u0131s\u0131"}
              className="security-record-pane"
              kind={"Platform \u00fcyesi"}
              title={selectedMember.displayName}
              facts={[{ label: "Kaynak", value: "Platform hesab\u0131" }]}
              note={"Rol de\u011fi\u015fikli\u011fi \u00fcye sat\u0131r\u0131ndaki rol alan\u0131ndan yap\u0131l\u0131r. Firma y\u00f6neticisi korumas\u0131 sunucu taraf\u0131ndan uygulan\u0131r."}
              onClose={() => selectMember("")}
            />
        )}
      </div>
    </section>
  );
}
