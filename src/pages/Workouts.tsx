import { Suspense } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import TopBar from "../components/TopBar";
import { useAuth } from "../context/AuthContext";
import signOut from "../functions/signOut";

const TABS = [
  { to: "/workouts", label: "Workout", end: true },
  { to: "/workouts/library", label: "Library" },
  { to: "/workouts/injuries", label: "Injuries" },
  { to: "/workouts/progress", label: "Progress" },
  { to: "/workouts/plan", label: "Plan" },
];

// Shell for the workouts section: the top bar, its own tabs, and the page.
export default function Workouts() {
  const { user } = useAuth();
  const { pathname } = useLocation();

  return (
    <div className="no-lookup max-w-xl mx-auto px-2 sm:px-6 min-h-dvh flex flex-col pb-[env(safe-area-inset-bottom)]">
      <TopBar
        userPhoto={
          user?.user_metadata?.avatar_url ?? user?.user_metadata?.picture
        }
        onSignOut={() => signOut(user?.id)}
      />
      <nav className="flex gap-1 sm:gap-2 overflow-x-auto scrollbar-none mb-4 -mx-2 px-2 sm:mx-0 sm:px-0 border-b border-base-content/12">
        {TABS.map(({ to, label, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `shrink-0 -mb-px border-b-2 px-2 sm:px-3 pt-1.5 pb-2 text-sm font-semibold transition ${
                isActive
                  ? "border-primary text-base-content"
                  : "border-transparent text-base-content/55 dark:text-base-content/70 hover:text-base-content dark:hover:text-base-content"
              }`
            }
          >
            {label}
          </NavLink>
        ))}
      </nav>
      <Suspense
        fallback={
          <div className="flex justify-center py-8 text-base-content/40 dark:text-base-content/70">
            <span className="loading loading-spinner loading-md"></span>
          </div>
        }
      >
        {/* Keyed so each tab fades in as it opens. */}
        <div key={pathname} className="flex flex-1 flex-col animate-fade-in">
          <Outlet />
        </div>
      </Suspense>
    </div>
  );
}
