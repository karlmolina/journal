import { useEffect, useState } from "react";
import { Link, NavLink } from "react-router-dom";
import { themeChange } from "theme-change";
import { useAuth } from "../context/AuthContext";
import BottomNav from "./BottomNav";

interface TopBarProps {
  userPhoto?: string | null;
  onSignOut: () => void;
}

const themes = [
  "light",
  "dark",
  "cupcake",
  "bumblebee",
  "emerald",
  "corporate",
  "synthwave",
  "retro",
  "cyberpunk",
  "valentine",
  "halloween",
  "garden",
  "forest",
  "aqua",
  "lofi",
  "pastel",
  "fantasy",
  "wireframe",
  "black",
  "luxury",
  "dracula",
  "cmyk",
  "autumn",
  "business",
  "acid",
  "lemonade",
  "night",
  "coffee",
  "winter",
  "dim",
  "nord",
  "sunset",
  "caramellatte",
  "abyss",
  "silk",
];

const PHOTO_CACHE_KEY = "journal_photo";
const DEFAULT_AVATAR = "https://api.dicebear.com/7.x/initials/svg?seed=User";

// Google rate-limits avatar requests and they need the network, so keep a
// data-URL copy of the photo and show that instantly on later loads.
function useCachedPhoto(src?: string | null) {
  const [cached, setCached] = useState<{ src: string; data: string } | null>(
    () => {
      try {
        return JSON.parse(localStorage.getItem(PHOTO_CACHE_KEY) ?? "null");
      } catch {
        return null;
      }
    },
  );
  const hit = cached && cached.src === src ? cached.data : null;

  useEffect(() => {
    if (!src || hit) return;
    let cancelled = false;
    fetch(src, { referrerPolicy: "no-referrer" })
      .then((res) => (res.ok ? res.blob() : Promise.reject(res.status)))
      .then(
        (blob) =>
          new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          }),
      )
      .then((data) => {
        if (cancelled) return;
        setCached({ src, data });
        try {
          localStorage.setItem(PHOTO_CACHE_KEY, JSON.stringify({ src, data }));
        } catch {
          // Ignore quota / private mode errors; the cache is only a convenience.
        }
      })
      // Not cacheable (offline, CORS); the <img> still loads the URL directly.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [src, hit]);

  return hit ?? src;
}

function ThemeSwatch({ theme }: { theme: string }) {
  return (
    <div
      data-theme={theme}
      className="bg-base-100 grid grid-cols-2 gap-0.5 rounded-md p-1 shadow-sm"
    >
      <div className="bg-base-content size-1 rounded-full"></div>
      <div className="bg-primary size-1 rounded-full"></div>
      <div className="bg-secondary size-1 rounded-full"></div>
      <div className="bg-accent size-1 rounded-full"></div>
    </div>
  );
}

// Pages kept in the profile menu so the tabs stay roomy.
const MENU_PAGES = [
  {
    to: "/sleep",
    label: "Sleep",
    icon: <path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11Z" />,
  },
  {
    to: "/goals",
    label: "Goals",
    icon: (
      <>
        <circle cx="12" cy="12" r="9" />
        <circle cx="12" cy="12" r="5" />
        <circle cx="12" cy="12" r="1" />
      </>
    ),
  },
  {
    to: "/settings",
    label: "Settings",
    icon: (
      <>
        <path d="M4 6h10" />
        <path d="M18 6h2" />
        <circle cx="16" cy="6" r="2" />
        <path d="M4 12h4" />
        <path d="M12 12h8" />
        <circle cx="10" cy="12" r="2" />
        <path d="M4 18h12" />
        <circle cx="18" cy="18" r="2" />
      </>
    ),
  },
];

function NavIcon({ children }: { children: React.ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export default function TopBar({ userPhoto, onSignOut }: TopBarProps) {
  const photo = useCachedPhoto(userPhoto);
  const { membership } = useAuth();

  // TopBar mounts after ThemeRoot (e.g. once auth/data finishes loading), so
  // bind the theme buttons here too.
  useEffect(() => {
    themeChange(false);
  }, []);

  return (
    <div className="flex justify-between items-center gap-2 py-2 sm:py-4">
      <BottomNav />
      <h1 className="text-2xl font-extrabold tracking-tight ml-2 sm:ml-0">
        Journal<span className="text-primary">8</span>
      </h1>

      <div className="flex items-center">
        {/* Profile dropdown. The photo fills its button while the other icons are
            small glyphs, so it is inset and given extra margin to look evenly
            spaced. */}
        <div className="dropdown dropdown-end ml-2">
          <div
            tabIndex={0}
            role="button"
            aria-label="Account"
            className="btn btn-ghost btn-circle avatar"
          >
            <div className="w-8 rounded-full ring-1 ring-base-content/10">
              {photo ? (
                <img
                  src={photo}
                  alt="Profile"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = DEFAULT_AVATAR;
                  }}
                />
              ) : (
                <img src={DEFAULT_AVATAR} alt="Default avatar" />
              )}
            </div>
          </div>

          <ul
            tabIndex={0}
            className="menu flex-nowrap dropdown-content bg-base-100 rounded-2xl mt-2 w-56 max-h-[80vh] overflow-y-auto p-1.5 shadow-lg border border-base-content/10 font-medium"
          >
            {MENU_PAGES.map(({ to, label, icon }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  className={({ isActive }) =>
                    `gap-3 ${isActive ? "text-primary font-bold" : ""}`
                  }
                  onClick={() =>
                    (document.activeElement as HTMLElement | null)?.blur()
                  }
                >
                  <NavIcon>{icon}</NavIcon>
                  {label}
                </NavLink>
              </li>
            ))}
            {membership?.admin && (
              <li>
                <Link to="/invites">Invites</Link>
              </li>
            )}
            {/* Theme picker, folded under the profile menu. */}
            <li>
              <details>
                <summary className="gap-3">
                  <ThemeSwatch theme="light" />
                  Theme
                </summary>
                <ul className="menu-sm">
                  {themes.map((theme) => (
                    <li key={theme}>
                      {/* theme-change switches the theme and saves it in localStorage */}
                      <button
                        className="gap-3 px-2 py-2 capitalize"
                        data-set-theme={theme}
                        data-act-class="[&_svg]:visible"
                      >
                        <ThemeSwatch theme={theme} />
                        <div className="truncate flex-1 text-left">{theme}</div>
                        <svg
                          xmlns="http://www.w3.org/2000/svg"
                          width="16"
                          height="16"
                          viewBox="0 0 24 24"
                          fill="currentColor"
                          className="invisible h-3 w-3 shrink-0"
                        >
                          <path d="M20.285 2l-11.285 11.567-5.286-5.011-3.714 3.716 9 8.728 15-15.285z"></path>
                        </svg>
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
            <li>
              <button onClick={onSignOut}>Sign out</button>
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
