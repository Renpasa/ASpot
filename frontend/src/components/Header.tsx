import { useAuth } from '../context/AuthContext';

interface HeaderProps {
  onLoginClick: () => void;
  onAddSpotClick: () => void;
  isCreatingMode?: boolean;
}

export default function Header({ onLoginClick, onAddSpotClick, isCreatingMode }: HeaderProps) {
  const { user, logout } = useAuth();

  return (
    <header className="bg-ink/95 backdrop-blur border-b border-white/10 sticky top-0 z-50">
      <div className="max-w-full mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex-shrink-0 flex items-center">
          <span className="font-display text-[22px] font-semibold text-cream tracking-tight">ASpot</span>
        </div>

        <div className="flex items-center space-x-4">
          {user ? (
            <>
              <button
                onClick={onAddSpotClick}
                className={`text-sm font-bold px-5 py-2 rounded-full transition-colors ${
                  isCreatingMode
                    ? 'bg-red-500/90 hover:bg-red-400 text-white'
                    : 'bg-brand hover:bg-brand-hover text-ink-deep'
                }`}
              >
                {isCreatingMode ? 'Cancel Add Spot' : 'Add Spot'}
              </button>
              <span className="text-sm text-taupe">
                Welcome, {user.username}
              </span>
              <button
                onClick={logout}
                className="text-sm font-semibold text-cream/75 hover:text-cream border border-white/15 rounded-full px-4 py-1.5 transition-colors"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <button
                onClick={onAddSpotClick}
                title="Login to add a spot"
                className="text-sm font-semibold px-5 py-2 rounded-full transition-colors border border-white/15 text-taupe hover:text-cream hover:border-white/30"
              >
                Add Spot
              </button>
              <button
                onClick={onLoginClick}
                className="bg-brand text-ink-deep text-sm font-bold px-5 py-2 rounded-full hover:bg-brand-hover transition-colors"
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
