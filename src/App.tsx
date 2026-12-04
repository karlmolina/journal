// src/App.tsx
import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import { openingPage } from "./hooks/useLastPage";

export default function App() {
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  // Worked out once, since asking marks today as opened.
  const opening = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (loading) return;
    if (user && opening.current === undefined) opening.current = openingPage();
    navigate(user ? (opening.current ?? "/journal") : "/signin", {
      replace: true,
    });
  }, [user, loading, navigate]);

  return (
    <div className="flex justify-center items-center h-dvh">
      <span
        className="loading loading-spinner loading-md text-base-content/40"
        aria-label="Loading"
      ></span>
    </div>
  );
}
