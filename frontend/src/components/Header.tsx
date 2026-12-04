import { useAuth } from '../context/AuthContext';

interface HeaderProps {
  onLoginClick: () => void;
  onAddSpotClick: () => void;
  isCreatingMode?: boolean;
}

export default function Header({ onLoginClick, onAddSpotClick, isCreatingMode }: HeaderProps) {
  const { user, logout } = useAuth();

  return (
    <header className="journal-header">
      <div className="journal-header-inner">
        <div className="flex-shrink-0 flex items-center">
          <span className="journal-brand">Aesthetic Spot<span>FIELD JOURNAL · TAIPEI & BEYOND</span></span>
        </div>

        <div className="flex items-center space-x-4">
          {user ? (
            <>
              <button
                onClick={onAddSpotClick}
                className={`journal-button ${
                  isCreatingMode
                    ? 'journal-button-secondary'
                    : 'journal-button-primary'
                }`}
              >
                {isCreatingMode ? 'Cancel Add Spot' : 'Add Spot'}
              </button>
              <span className="text-sm font-medium text-gray-700">
                Welcome, {user.username}
              </span>
              <button
                onClick={logout}
                className="journal-button journal-button-secondary"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <button
                onClick={onAddSpotClick}
                title="Login to add a spot"
                className="journal-button journal-button-secondary"
              >
                Add Spot
              </button>
              <button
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
