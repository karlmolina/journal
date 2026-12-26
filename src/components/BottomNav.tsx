import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useSettings } from "../functions/settings";
import { sectionIndex } from "../functions/sectionSwipe";
import useSectionSwipe from "../hooks/useSectionSwipe";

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

// Sliding a finger along the bar lights up the tab under it, and letting go
// there opens it. A quick flick along the bar without crossing into another
// tab goes one section over, like swiping the page.
function useBarSlide(enabled: boolean) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [preview, setPreview] = useState<number | null>(null);
  const drag = useRef<{ x: number; t: number; moved: boolean } | null>(null);
  // A slide ends with a click on the tab it started on; that one is ignored.
  const swallowClick = useRef(false);

  const tabAt = (el: HTMLElement, x: number) => {
    const { left, width } = el.getBoundingClientRect();
    const i = Math.floor(((x - left) / width) * SECTIONS.length);
    return Math.min(SECTIONS.length - 1, Math.max(0, i));
  };

  const bind = enabled
    ? {
        onTouchStart: (e: React.TouchEvent<HTMLElement>) => {
          swallowClick.current = false;
          drag.current =
            e.touches.length === 1
              ? { x: e.touches[0].clientX, t: performance.now(), moved: false }
              : null;
        },
        onTouchMove: (e: React.TouchEvent<HTMLElement>) => {
          const d = drag.current;
          if (!d || e.touches.length !== 1) return;
          const x = e.touches[0].clientX;
          if (!d.moved && Math.abs(x - d.x) < 12) return;
          d.moved = true;
          setPreview(tabAt(e.currentTarget, x));
        },
        onTouchEnd: (e: React.TouchEvent<HTMLElement>) => {
          const d = drag.current;
          drag.current = null;
          setPreview(null);
          if (!d?.moved) return;
          swallowClick.current = true;
          const x = e.changedTouches[0]?.clientX ?? d.x;
          const current = sectionIndex(pathname);
          let target = tabAt(e.currentTarget, x);
          const quick = performance.now() - d.t < 300;
          if (target === current && quick && Math.abs(x - d.x) > 30)
            target = current + (x < d.x ? -1 : 1);
          const to = SECTIONS[target]?.to;
          if (to && target !== current) navigate(to);
        },
        onTouchCancel: () => {
          drag.current = null;
          setPreview(null);
        },
        style: { touchAction: "none" } as React.CSSProperties,
      }
    : {};

  const onClick = (e: React.MouseEvent) => {
    if (!swallowClick.current) return;
    swallowClick.current = false;
    e.preventDefault();
  };

  return { bind, preview, onClick };
}

// The app's sections as tabs along the bottom of the screen, like a phone
// app. Its height goes into --safe-bottom so bottom bars, floating buttons and
// page padding stay above it.
export default function BottomNav() {
  const ref = useRef<HTMLElement>(null);
  const typing = useTyping();
  const [{ swipeSections }] = useSettings();
  useSectionSwipe(swipeSections);
  const slide = useBarSlide(swipeSections);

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
      <div
        className="mx-auto grid max-w-xl grid-cols-4"
        data-no-swipe
        {...slide.bind}
      >
        {SECTIONS.map(({ to, label, icon }, i) => (
          <NavLink
            key={to}
            to={to}
            onClick={slide.onClick}
            className={({ isActive: current }) => {
              const isActive =
                slide.preview === null ? current : slide.preview === i;
              return `relative flex flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-semibold tracking-wide transition active:scale-95 ${
                isActive
                  ? "text-primary"
                  : "text-base-content/50 dark:text-base-content/65 hover:text-base-content dark:hover:text-base-content"
              }`;
            }}
          >
            {({ isActive: current }) => {
              const isActive =
                slide.preview === null ? current : slide.preview === i;
              return (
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
              );
            }}
          </NavLink>
        ))}
      </div>
    </nav>,
    document.body,
  );
}
