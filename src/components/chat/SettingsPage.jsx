// Phase 4 Settings page. Plain React implementation of the shadcn/ui
// Tabs, Radio Group, Avatar, Alert Dialog, Button, Separator and Input
// patterns with Lucide-style inline outline icons, matching the rest
// of DocChat (no Tailwind/shadcn stack, no extra dependency). Theme
// state is the shared global preference in utils/theme; sign out and
// account deletion call the existing auth operations.
import { useEffect, useRef, useState } from 'react';
import { authRepository } from '../../data/authRepository';
import { docChatRepository } from '../../data/docchatRepository';
import {
  THEME_CHANGE_EVENT,
  setThemePreference,
  storedThemePreference,
} from '../../utils/theme';

const iconProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

const ICONS = {
  settings: (
    <svg {...iconProps} data-icon="settings"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.9 2.9l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.9-2.9l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.9-2.9l.1.1a1.7 1.7 0 0 0 1.9.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.9 2.9l-.1.1a1.7 1.7 0 0 0-.3 1.9v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.2a1.7 1.7 0 0 0-1.4 1z" /></svg>
  ),
  userRound: (
    <svg {...iconProps} data-icon="user-round"><circle cx="12" cy="8" r="5" /><path d="M20 21a8 8 0 0 0-16 0" /></svg>
  ),
  shield: (
    <svg {...iconProps} data-icon="shield"><path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" /></svg>
  ),
  sun: (
    <svg {...iconProps} data-icon="sun"><circle cx="12" cy="12" r="4" /><path d="M12 2v2" /><path d="M12 20v2" /><path d="m4.93 4.93 1.41 1.41" /><path d="m17.66 17.66 1.41 1.41" /><path d="M2 12h2" /><path d="M20 12h2" /><path d="m6.34 17.66-1.41 1.41" /><path d="m19.07 4.93-1.41 1.41" /></svg>
  ),
  moon: (
    <svg {...iconProps} data-icon="moon"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" /></svg>
  ),
  circleCheck: (
    <svg {...iconProps} data-icon="circle-check"><circle cx="12" cy="12" r="10" /><path d="m9 12 2 2 4-4" /></svg>
  ),
  logOut: (
    <svg {...iconProps} data-icon="log-out"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><path d="m16 17 5-5-5-5" /><path d="M21 12H9" /></svg>
  ),
  triangleAlert: (
    <svg {...iconProps} data-icon="triangle-alert"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" /><path d="M12 9v4" /><path d="M12 17h.01" /></svg>
  ),
  trash: (
    <svg {...iconProps} data-icon="trash-2"><path d="M3 6h18" /><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" /><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" /><path d="M10 11v6M14 11v6" /></svg>
  ),
  x: (
    <svg {...iconProps} data-icon="x"><path d="M18 6 6 18M6 6l12 12" /></svg>
  ),
  loader: (
    <svg {...iconProps} data-icon="loader-circle" className="settings-spinner"><path d="M21 12a9 9 0 1 1-6.219-8.56" /></svg>
  ),
};

const TABS = [
  { id: 'general', label: 'General', icon: ICONS.settings },
  { id: 'account', label: 'Account', icon: ICONS.userRound },
  { id: 'data', label: 'Data & privacy', icon: ICONS.shield },
];

const APPEARANCES = [
  { value: 'light', label: 'Light', icon: ICONS.sun },
  { value: 'dark', label: 'Dark', icon: ICONS.moon },
];

// Miniature DocChat workspace drawn with CSS: sidebar with logo and
// navigation lines, main area with a message and a composer with a
// blue send button.
function ThemePreview({ variant }) {
  const pane = (mode) => (
    <span className={`settings-preview-pane preview-${mode}`}>
      <span className="settings-preview-sidebar">
        <span className="settings-preview-logo" />
        <span className="settings-preview-line wide" />
        <span className="settings-preview-line" />
        <span className="settings-preview-line" />
      </span>
      <span className="settings-preview-main">
        <span className="settings-preview-message" />
        <span className="settings-preview-message short" />
        <span className="settings-preview-composer">
          <span className="settings-preview-send" />
        </span>
      </span>
    </span>
  );
  return (
    <span className="settings-preview" aria-hidden="true">
      {pane(variant)}
    </span>
  );
}

function AppearanceSection() {
  const [preference, setPreference] = useState(() => storedThemePreference());
  const cardRefs = useRef([]);

  // Stay in sync when the sidebar toggle changes the shared
  // preference. Light is the default; dark is explicit only.
  useEffect(() => {
    const sync = () => setPreference(storedThemePreference());
    window.addEventListener(THEME_CHANGE_EVENT, sync);
    return () => window.removeEventListener(THEME_CHANGE_EVENT, sync);
  }, []);

  const choose = (value) => setPreference(setThemePreference(value));

  const onKeyDown = (event, index) => {
    let next = null;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % APPEARANCES.length;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index + APPEARANCES.length - 1) % APPEARANCES.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = APPEARANCES.length - 1;
    if (next === null) return;
    event.preventDefault();
    choose(APPEARANCES[next].value);
    cardRefs.current[next]?.focus();
  };

  return (
    <section aria-labelledby="settings-appearance-heading">
      <h2 id="settings-appearance-heading" className="settings-section-heading">Appearance</h2>
      <p className="settings-section-desc">Choose how DocChat looks on your device.</p>
      <div className="settings-appearance-cards" role="radiogroup" aria-label="Appearance">
        {APPEARANCES.map((option, index) => {
          const selected = preference === option.value;
          return (
            <button
              key={option.value}
              ref={(el) => { cardRefs.current[index] = el; }}
              type="button"
              role="radio"
              aria-checked={selected}
              aria-label={`${option.label} appearance`}
              tabIndex={selected ? 0 : -1}
              className={`settings-appearance-card${selected ? ' selected' : ''}`}
              onClick={() => choose(option.value)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              <ThemePreview variant={option.value} />
              <span className="settings-appearance-label">
                <span className="settings-icon" aria-hidden="true">{option.icon}</span>
                {option.label}
                {selected && (
                  <span className="settings-appearance-check" aria-hidden="true">{ICONS.circleCheck}</span>
                )}
              </span>
            </button>
          );
        })}
      </div>
      <div className="settings-separator" role="separator" />
      <div className="settings-row">
        <div>
          <p className="settings-row-label">Application language</p>
          <p className="settings-row-desc">Display language used in DocChat.</p>
        </div>
        <span className="settings-row-value">English</span>
      </div>
    </section>
  );
}

function AccountSection({ userDisplayName, username, userEmail, avatarUrl, onSignOut }) {
  const [signingOut, setSigningOut] = useState(false);
  const [error, setError] = useState('');
  const initials = (userDisplayName || 'DocChat')
    .split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part[0]).join('').toUpperCase();

  const signOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setError('');
    try {
      await onSignOut?.();
    } catch (err) {
      setError(err?.message || 'Sign out failed. Please try again.');
      setSigningOut(false);
    }
  };

  return (
    <section aria-labelledby="settings-account-heading">
      <h2 id="settings-account-heading" className="settings-section-heading">Your account</h2>
      <p className="settings-section-desc">Manage your identity and active session.</p>
      <div className="settings-card">
        <div className="settings-identity">
          {avatarUrl ? (
            <img className="settings-avatar" src={avatarUrl} alt="" />
          ) : (
            <span className="settings-avatar" aria-hidden="true">{initials}</span>
          )}
          <span className="settings-identity-text">
            <span className="settings-identity-name">{userDisplayName}</span>
            <span className="settings-identity-sub">Personal account</span>
          </span>
        </div>
        <div className="settings-separator" role="separator" />
        <dl className="settings-fields">
          <div className="settings-field">
            <dt>Username</dt>
            <dd>{username || userDisplayName}</dd>
          </div>
          {userEmail && (
            <div className="settings-field">
              <dt>Email address</dt>
              <dd>{userEmail}</dd>
            </div>
          )}
        </dl>
      </div>

      <h3 className="settings-subsection-heading">Session</h3>
      <div className="settings-row">
        <div>
          <p className="settings-row-label">Sign out</p>
          <p className="settings-row-desc">End your current DocChat session.</p>
        </div>
        <button
          type="button"
          className="settings-btn settings-btn-outline"
          disabled={signingOut}
          aria-busy={signingOut || undefined}
          onClick={signOut}
        >
          <span className="settings-icon" aria-hidden="true">
            {signingOut ? ICONS.loader : ICONS.logOut}
          </span>
          {signingOut ? 'Signing out' : 'Sign out'}
        </button>
      </div>
      {error && <p className="settings-error" role="alert">{error}</p>}
    </section>
  );
}

function DeleteAccountDialog({ open, onClose, onDeleted, deleteAccount }) {
  const [confirmText, setConfirmText] = useState('');
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useRef(null);
  const confirmRef = useRef(null);

  // Parent mounts a fresh dialog per open, so confirmation input
  // always starts reset.
  useEffect(() => {
    confirmRef.current?.focus();
  }, []);

  if (!open) return null;

  const canDelete = confirmText === 'DELETE' && password.length > 0 && !deleting;

  const close = () => {
    if (!deleting) onClose();
  };

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = dialogRef.current?.querySelectorAll(
      'button:not([disabled]), input:not([disabled])'
    );
    if (!focusable?.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!canDelete) return;
    setDeleting(true);
    setError('');
    try {
      await deleteAccount(password);
      onDeleted?.();
    } catch (err) {
      setError(err?.message || 'Account deletion failed. Please try again.');
      setDeleting(false);
    }
  };

  return (
    <div className="settings-dialog-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div
        ref={dialogRef}
        className="settings-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="settings-delete-title"
        aria-describedby="settings-delete-desc"
        onKeyDown={onKeyDown}
      >
        <div className="settings-dialog-header">
          <h2 id="settings-delete-title">Delete your account?</h2>
          <button
            type="button"
            className="settings-dialog-close"
            aria-label="Close dialog"
            disabled={deleting}
            onClick={close}
          >
            <span className="settings-icon" aria-hidden="true">{ICONS.x}</span>
          </button>
        </div>
        <p id="settings-delete-desc" className="settings-dialog-desc">
          This permanently deletes your account, your uploaded documents and
          their stored originals, indexed document content, conversations and
          usage records. This action cannot be undone.
        </p>
        <form onSubmit={submit}>
          <label className="settings-dialog-label" htmlFor="settings-delete-confirm">
            Type DELETE to confirm.
          </label>
          <input
            ref={confirmRef}
            id="settings-delete-confirm"
            className="settings-input"
            type="text"
            placeholder="DELETE"
            autoComplete="off"
            value={confirmText}
            disabled={deleting}
            onChange={(e) => setConfirmText(e.target.value)}
          />
          <label className="settings-dialog-label" htmlFor="settings-delete-password">
            Re-enter your password.
          </label>
          <input
            id="settings-delete-password"
            className="settings-input"
            type="password"
            placeholder="Password"
            autoComplete="current-password"
            value={password}
            disabled={deleting}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && <p className="settings-error" role="alert">{error}</p>}
          <div className="settings-dialog-footer">
            <button
              type="button"
              className="settings-btn settings-btn-outline"
              disabled={deleting}
              onClick={close}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="settings-btn settings-btn-destructive-solid"
              disabled={!canDelete}
              aria-busy={deleting || undefined}
            >
              {deleting && (
                <span className="settings-icon" aria-hidden="true">{ICONS.loader}</span>
              )}
              {deleting ? 'Deleting account' : 'Delete account'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function DataPrivacySection({ onAccountDeleted, deleteAccount }) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const triggerRef = useRef(null);

  const closeDialog = () => {
    setDialogOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <section aria-labelledby="settings-data-heading">
      <h2 id="settings-data-heading" className="settings-section-heading">Data &amp; privacy</h2>
      <p className="settings-section-desc">Manage your personal data and account.</p>
      <div className="settings-card">
        <div className="settings-row">
          <div>
            <p className="settings-row-label">Export your data</p>
            <p className="settings-row-desc">
              Download your documents text, chats and messages as JSON.
              Documents and chats are kept until you delete them; AI usage
              records are purged after 90 days.
            </p>
          </div>
          <button type="button" className="settings-btn" onClick={async () => {
            const data = await docChatRepository.exportUserData();
            const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
            const link = document.createElement('a');
            link.href = url; link.download = 'docchat-export.json'; link.click();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}>Export data</button>
        </div>
      </div>
      <div className="settings-card settings-danger-zone">
        <h3 className="settings-danger-heading">
          <span className="settings-icon" aria-hidden="true">{ICONS.triangleAlert}</span>
          Danger zone
        </h3>
        <div className="settings-separator" role="separator" />
        <div className="settings-row">
          <div>
            <p className="settings-row-label">Delete account</p>
            <p className="settings-row-desc">
              Permanently delete your account, documents and conversations.
              This action cannot be undone.
            </p>
          </div>
          <button
            ref={triggerRef}
            type="button"
            className="settings-btn settings-btn-destructive-outline"
            onClick={() => setDialogOpen(true)}
          >
            <span className="settings-icon" aria-hidden="true">{ICONS.trash}</span>
            Delete account
          </button>
        </div>
      </div>
      {dialogOpen && (
        <DeleteAccountDialog
          open={dialogOpen}
        onClose={closeDialog}
        onDeleted={onAccountDeleted}
          deleteAccount={deleteAccount}
        />
      )}
    </section>
  );
}

export default function SettingsPage({
  userDisplayName,
  username,
  userEmail,
  avatarUrl,
  onSignOut,
  onAccountDeleted,
  deleteAccount = (password) => authRepository.deleteAccount(password),
  settingsTab = 'general',
  onTabChange,
}) {
  const tabFromRoute = settingsTab === 'privacy' ? 'data' : settingsTab;
  const [activeTab, setActiveTab] = useState(
    TABS.some((tab) => tab.id === tabFromRoute) ? tabFromRoute : 'general'
  );
  const [previousRouteTab, setPreviousRouteTab] = useState(tabFromRoute);
  if (tabFromRoute !== previousRouteTab) {
    setPreviousRouteTab(tabFromRoute);
    setActiveTab(TABS.some((tab) => tab.id === tabFromRoute) ? tabFromRoute : 'general');
  }
  const selectTab = (id) => {
    setActiveTab(id);
    onTabChange?.(id === 'data' ? 'privacy' : id);
  };
  const tabRefs = useRef([]);

  const onTabKeyDown = (event, index) => {
    let next = null;
    if (event.key === 'ArrowRight') next = (index + 1) % TABS.length;
    else if (event.key === 'ArrowLeft') next = (index + TABS.length - 1) % TABS.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = TABS.length - 1;
    if (next === null) return;
    event.preventDefault();
    selectTab(TABS[next].id);
    tabRefs.current[next]?.focus();
  };

  return (
    <section className="settings-page" aria-labelledby="settings-heading">
      <h1 id="settings-heading" className="settings-title">Settings</h1>
      <p className="settings-subtitle">Manage your preferences and account settings.</p>

      <div className="settings-tabs" role="tablist" aria-label="Settings">
        {TABS.map((tab, index) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => { tabRefs.current[index] = el; }}
              type="button"
              role="tab"
              id={`settings-tab-${tab.id}`}
              aria-selected={selected}
              aria-controls={`settings-panel-${tab.id}`}
              tabIndex={selected ? 0 : -1}
              className={`settings-tab${selected ? ' active' : ''}`}
              onClick={() => selectTab(tab.id)}
              onKeyDown={(event) => onTabKeyDown(event, index)}
            >
              <span className="settings-icon" aria-hidden="true">{tab.icon}</span>
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`settings-panel-${activeTab}`}
        aria-labelledby={`settings-tab-${activeTab}`}
        className="settings-tabpanel"
      >
        {activeTab === 'general' && <AppearanceSection />}
        {activeTab === 'account' && (
          <AccountSection
            userDisplayName={userDisplayName}
            username={username}
            userEmail={userEmail}
            avatarUrl={avatarUrl}
            onSignOut={onSignOut}
          />
        )}
        {activeTab === 'data' && (
          <DataPrivacySection
            onAccountDeleted={onAccountDeleted}
            deleteAccount={deleteAccount}
          />
        )}
      </div>
    </section>
  );
}
