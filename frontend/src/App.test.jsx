import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider } from "./context/AuthContext.jsx";

// No backend is running in unit tests, so the session restore must fail cleanly.
vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("offline"))));

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider>
        <App />
      </AuthProvider>
    </MemoryRouter>
  );
}

describe("routing and auth guard", () => {
  it("renders the landing page with its primary call to action", () => {
    renderAt("/");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/send anything between your devices/i);
    expect(screen.getAllByRole("link", { name: /sign in/i }).length).toBeGreaterThan(0);
  });

  it("sends anonymous users from protected pages to login", async () => {
    renderAt("/app/files");
    await waitFor(() => expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument());
  });

  it("redirects previously copied invite links to the protected share page", async () => {
    renderAt("/share?join=123456");
    await waitFor(() => expect(screen.getByRole("heading", { name: /welcome back/i })).toBeInTheDocument());
  });

  it("shows a 404 page for unknown routes", () => {
    renderAt("/no-such-page");
    expect(screen.getByText(/this page does not exist/i)).toBeInTheDocument();
  });
});

describe("login form", () => {
  it("rejects an invalid email before calling the API", async () => {
    renderAt("/login");
    await waitFor(() => screen.getByLabelText(/email address/i));
    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "not-an-email" } });
    fireEvent.click(screen.getByRole("button", { name: /send me a code/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/valid email address/i);
  });
});
