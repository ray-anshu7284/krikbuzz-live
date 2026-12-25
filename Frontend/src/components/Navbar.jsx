import { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

function Navbar() {
  const { user, isAuthenticated, isAdmin, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    setMenuOpen(false);
    navigate("/login");
  }

  function linkClass({ isActive }) {
    return isActive
      ? "text-emerald-400 font-medium"
      : "text-slate-300 hover:text-white transition";
  }

  return (
    <header className="sticky top-0 z-50 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
        <Link
          to="/"
          className="flex items-center gap-2 text-lg font-bold tracking-tight text-white"
          onClick={() => setMenuOpen(false)}
        >
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500 text-sm font-black text-slate-950">
            KL
          </span>
          <span>
            Krikbuzz <span className="text-emerald-400">Live</span>
          </span>
        </Link>

        {/* Desktop navigation */}
        <nav className="hidden items-center gap-6 text-sm md:flex">
          <NavLink to="/" end className={linkClass}>
            Home
          </NavLink>
          <NavLink to="/matches/demo" className={linkClass}>
            Live Match
          </NavLink>
          <NavLink to="/predictions/demo" className={linkClass}>
            Predictions
          </NavLink>
          <NavLink to="/chat/demo" className={linkClass}>
            Fan Chat
          </NavLink>
          <NavLink to="/ask-match/demo" className={linkClass}>
            Ask Match
          </NavLink>
          {isAdmin && (
            <NavLink to="/admin" className={linkClass}>
              Admin
            </NavLink>
          )}
        </nav>

        {/* Desktop auth buttons */}
        <div className="hidden items-center gap-3 md:flex">
          {isAuthenticated ? (
            <>
              <span className="rounded-full bg-slate-800 px-3 py-1 text-xs font-medium text-slate-200">
                {user.name}
                {isAdmin ? " (Admin)" : ""}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-200 transition hover:bg-slate-800"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="rounded-lg px-3 py-1.5 text-sm text-slate-200 transition hover:bg-slate-800"
              >
                Login
              </Link>
              <Link
                to="/signup"
                className="rounded-lg bg-emerald-500 px-3.5 py-1.5 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400"
              >
                Sign Up
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          aria-label="Toggle navigation menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen(!menuOpen)}
          className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-200 md:hidden"
        >
          {menuOpen ? "Close" : "Menu"}
        </button>
      </div>

      {/* Mobile dropdown */}
      {menuOpen && (
        <div className="border-t border-slate-800 bg-slate-950 px-4 py-4 md:hidden">
          <div className="flex flex-col gap-3 text-sm">
            <NavLink to="/" end className={linkClass} onClick={() => setMenuOpen(false)}>
              Home
            </NavLink>
            <NavLink to="/matches/demo" className={linkClass} onClick={() => setMenuOpen(false)}>
              Live Match
            </NavLink>
            <NavLink to="/predictions/demo" className={linkClass} onClick={() => setMenuOpen(false)}>
              Predictions
            </NavLink>
            <NavLink to="/chat/demo" className={linkClass} onClick={() => setMenuOpen(false)}>
              Fan Chat
            </NavLink>
            <NavLink to="/ask-match/demo" className={linkClass} onClick={() => setMenuOpen(false)}>
              Ask Match
            </NavLink>
            {isAdmin && (
              <NavLink to="/admin" className={linkClass} onClick={() => setMenuOpen(false)}>
                Admin
              </NavLink>
            )}

            <div className="mt-2 border-t border-slate-800 pt-3">
              {isAuthenticated ? (
                <div className="flex items-center justify-between">
                  <span className="text-slate-300">{user.name}</span>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="rounded-lg border border-slate-700 px-3 py-1.5 text-sm text-slate-200"
                  >
                    Logout
                  </button>
                </div>
              ) : (
                <div className="flex gap-3">
                  <Link
                    to="/login"
                    onClick={() => setMenuOpen(false)}
                    className="flex-1 rounded-lg border border-slate-700 py-2 text-center text-slate-200"
                  >
                    Login
                  </Link>
                  <Link
                    to="/signup"
                    onClick={() => setMenuOpen(false)}
                    className="flex-1 rounded-lg bg-emerald-500 py-2 text-center font-semibold text-slate-950"
                  >
                    Sign Up
                  </Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

export default Navbar;
