import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NavLink } from "react-router-dom";

const SECTIONS = [
  {
    to: "/journal",
    label: "Journal",
    icon: (
      <>
        <path d="M12 20h9" />
        <path d="M16.4 3.6a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z" />
      </>
    ),
  },
  {
    to: "/workouts",
    label: "Workouts",
    icon: (
      <>
        <path d="M6.5 6.5v11" />
        <path d="M17.5 6.5v11" />
        <path d="M3 9.5v5" />
        <path d="M21 9.5v5" />
        <path d="M6.5 12h11" />
      </>
    ),
  },
  {
    to: "/todos",
    label: "Todos",
    icon: (
      <>
        <rect x="3.5" y="3.5" width="17" height="17" rx="2" />
        <path d="m8 12 3 3 5-6" />
      </>
    ),
  },
  {
    to: "/meals",
    label: "Meals",
    icon: (
      <>
        <path d="M3 2v7a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V2" />
        <path d="M7 2v20" />
        <path d="M21 15V2a5 5 0 0 0-5 5v6a2 2 0 0 0 2 2h3Zm0 0v7" />
      </>
    ),
  },
];

// Whether the on-screen keyboard is probably up: a text field has focus on a
// touch screen. The tab bar steps aside then so the field keeps the room.
function useTyping() {
  const [typing, setTyping] = useState(false);
  useLayoutEffect(() => {
    const touch = window.matchMedia?.("(pointer: coarse)").matches ?? false;
    if (!touch) return;
    const editable = (el: Element | null) =>
      el instanceof HTMLTextAreaElement ||
      (el instanceof HTMLInputElement &&
        !["button", "checkbox", "radio", "range", "submit", "file"].includes(
          el.type,
        )) ||
      (el instanceof HTMLElement && el.isContentEditable);
    const update = () => setTyping(editable(document.activeElement));
    update();
    // focusout fires before the next field gets focus, so wait a tick to
    // avoid flashing the bar between two fields.
    const later = () => setTimeout(update, 0);
    document.addEventListener("focusin", update);
    document.addEventListener("focusout", later);
    return () => {
      document.removeEventListener("focusin", update);
      document.removeEventListener("focusout", later);
    };
  }, []);
  return typing;
}

// The app's sections as tabs along the bottom of the screen, like a phone
// app. Its height goes into --safe-bottom so bottom bars, floating buttons and
// page padding stay above it.
export default function BottomNav() {
  const ref = useRef<HTMLElement>(null);
  const typing = useTyping();

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typing) return;
    const root = document.documentElement;
    const update = () =>
      root.style.setProperty("--safe-bottom", `${el.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => {
      observer.disconnect();
      root.style.removeProperty("--safe-bottom");
    };
  }, [typing]);

  return createPortal(
    <nav
      ref={ref}
      aria-label="Sections"
      hidden={typing}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-base-content/10 bg-base-100 pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-xl grid-cols-4">
        {SECTIONS.map(({ to, label, icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `relative flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-semibold tracking-wide transition active:scale-95 ${
                isActive
                  ? "text-primary"
                  : "text-base-content/50 dark:text-base-content/65 hover:text-base-content dark:hover:text-base-content"
              }`
            }
          >
            {({ isActive }) => (
              <>
                {/* A short rule over the current tab, like the underline the
                    tabs had at the top. */}
                <span
                  aria-hidden="true"
                  className={`absolute top-0 h-0.5 w-8 rounded-full bg-primary transition-opacity ${
                    isActive ? "opacity-100" : "opacity-0"
                  }`}
                />
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={isActive ? 2.25 : 1.9}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {icon}
                </svg>
                {label}
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>,
    document.body,
  );
}
