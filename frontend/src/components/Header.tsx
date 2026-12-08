import { useAuth } from '../context/AuthContext';

interface HeaderProps {
  onLoginClick: () => void;
  onAddSpotClick: () => void;
  isCreatingMode?: boolean;
}

function CameraMark() {
  return (
    <svg
      className="quiet-brand-mark"
      viewBox="0 0 24 24"
      width="21"
      height="21"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="2.75" y="6.75" width="18.5" height="13" rx="2.6" />
      <path d="M8.1 6.75 9.7 4.5h4.6l1.6 2.25" />
      <circle cx="12" cy="13.1" r="3.6" />
    </svg>
  );
}

export default function Header({ onLoginClick, onAddSpotClick, isCreatingMode }: HeaderProps) {
  const { user, logout } = useAuth();

  return (
    <header className="journal-header">
      <div className="journal-header-inner">
        <span className="journal-brand">
          <CameraMark />
          ASpot
        </span>

        <div className="journal-header-actions">
          {user ? (
            <>
              <span className="quiet-header-user">@{user.username}</span>
              <button
                type="button"
                onClick={onAddSpotClick}
                className={`journal-button ${
                  isCreatingMode
                    ? 'journal-button-secondary'
                    : 'journal-button-primary'
                }`}
              >
                {isCreatingMode ? 'Cancel Add Spot' : 'Add Spot'}
              </button>
              <button
                type="button"
                onClick={logout}
                className="journal-button journal-button-secondary"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onAddSpotClick}
                title="Login to add a spot"
                className="journal-button journal-button-secondary"
              >
                Add Spot
              </button>
              <button
                type="button"
                onClick={onLoginClick}
                className="journal-button journal-button-primary"
              >
                Login / Register
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
