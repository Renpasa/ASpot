import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../api/client';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function AuthModal({ isOpen, onClose }: AuthModalProps) {
  const [isLoginMode, setIsLoginMode] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const { login } = useAuth();

  // Reset form state when modal opens
  useEffect(() => {
    if (isOpen) {
      setIsLoginMode(true);
      setEmail('');
      setPassword('');
      setUsername('');
      setError(null);
      setLoading(false);
    }
  }, [isOpen]);

  // Handle Escape key to close
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (isLoginMode) {
        const response = await api.post('/auth/login', { email, password });
        login(response.data.user, response.data.token);
        onClose();
      } else {
        await api.post('/auth/register', { username, email, password });
        // Successfully registered
        try {
          // Automatically login after register
          const loginResponse = await api.post('/auth/login', { email, password });
          login(loginResponse.data.user, loginResponse.data.token);
          onClose();
        } catch {
          // Auto-login failed, but registration succeeded
          setIsLoginMode(true);
          setError('Account created, please sign in.');
        }
      }
    } catch (err: unknown) {
      const errorObj = err as { response?: { data?: { error?: string } } };
      if (errorObj.response && errorObj.response.data && errorObj.response.data.error) {
        setError(errorObj.response.data.error);
      } else {
        setError('An unexpected error occurred. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  const toggleMode = () => {
    setIsLoginMode(!isLoginMode);
    setError(null);
    setEmail('');
    setPassword('');
    setUsername('');
  };

  return (
    <div 
      className="fixed inset-0 bg-black/70 backdrop-blur-sm flex items-center justify-center z-[9999]"
      onClick={onClose}
    >
      <div 
        className="bg-[#1d1912] border border-white/10 rounded-2xl shadow-2xl p-8 w-full max-w-md relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute top-4 right-4 text-taupe hover:text-cream focus:outline-none"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12"></path>
          </svg>
        </button>

        <h2 className="font-display text-[26px] font-semibold mb-6 text-cream text-center">
          {isLoginMode ? 'Login to Aesthetic Spot' : 'Create an Account'}
        </h2>

        {error && (
          <div className="bg-red-500/10 border border-red-400/30 rounded-xl p-4 mb-6">
            <p className="text-red-200 text-sm">{error}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {!isLoginMode && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-[0.12em] text-taupe mb-2">Username</label>
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-4 py-2.5 bg-ink border border-white/10 rounded-xl text-cream placeholder:text-taupe/60 focus:outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/25"
                placeholder="coolphotographer"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-bold uppercase tracking-[0.12em] text-taupe mb-2">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-2.5 bg-ink border border-white/10 rounded-xl text-cream placeholder:text-taupe/60 focus:outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/25"
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-[0.12em] text-taupe mb-2">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-2.5 bg-ink border border-white/10 rounded-xl text-cream placeholder:text-taupe/60 focus:outline-none focus:border-brand/60 focus:ring-2 focus:ring-brand/25"
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-brand text-ink-deep font-bold py-2.5 px-4 rounded-full hover:bg-brand-hover focus:outline-none focus:ring-2 focus:ring-brand/40 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {loading ? 'Processing...' : (isLoginMode ? 'Sign In' : 'Sign Up')}
          </button>
        </form>

        <div className="mt-6 text-center">
          <p className="text-sm text-taupe">
            {isLoginMode ? "Don't have an account? " : "Already have an account? "}
            <button
              type="button"
              onClick={toggleMode}
              className="text-brand hover:text-brand-hover font-bold focus:outline-none"
            >
              {isLoginMode ? 'Register here' : 'Login here'}
            </button>
          </p>
        </div>
      </div>
    </div>
  );
}
