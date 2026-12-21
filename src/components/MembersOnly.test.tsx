import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import { AuthContext, type AuthContextValue } from "../context/AuthContext";
import MembersOnly from "./MembersOnly";

vi.mock("./ClaudeNotes", () => ({ default: () => null }));

function renderAt(auth: Partial<AuthContextValue>) {
  const value: AuthContextValue = {
    user: null,
    loading: false,
    membership: null,
    refreshMembership: async () => {},
    ...auth,
  };
  return render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={["/goals"]}>
        <Routes>
          <Route path="/signin" element={<p>Sign in page</p>} />
          <Route
            path="/goals"
            element={
              <MembersOnly>
                <p>Goals page</p>
              </MembersOnly>
            }
          />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe("MembersOnly", () => {
  it("sends a signed-out visitor to sign in instead of showing the page", () => {
    renderAt({ user: null, loading: false });
    expect(screen.getByText("Sign in page")).toBeInTheDocument();
    expect(screen.queryByText("Goals page")).not.toBeInTheDocument();
  });

  it("waits while sign-in is still being checked", () => {
    renderAt({ user: null, loading: true });
    expect(screen.getByLabelText("Loading")).toBeInTheDocument();
    expect(screen.queryByText("Sign in page")).not.toBeInTheDocument();
  });

  it("shows the page to a signed-in member", () => {
    renderAt({
      user: { id: "u1" } as User,
      membership: { member: true, admin: false },
    });
    expect(screen.getByText("Goals page")).toBeInTheDocument();
  });
});
