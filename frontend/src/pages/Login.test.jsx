import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import Login from "./Login.jsx";

const mocks = vi.hoisted(() => ({ post: vi.fn(), signIn: vi.fn() }));

vi.mock("../lib/api.js", () => ({ api: { post: mocks.post } }));
vi.mock("../context/AuthContext.jsx", () => ({ useAuth: () => ({ signIn: mocks.signIn }) }));

function LocationProbe() {
  const location = useLocation();
  return <p data-testid="location">{`${location.pathname}${location.search}${location.hash}`}</p>;
}

describe("login redirect", () => {
  beforeEach(() => {
    mocks.post.mockReset();
    mocks.signIn.mockReset();
  });

  it("preserves invite query parameters through sign-in", async () => {
    mocks.post
      .mockResolvedValueOnce({ data: {} })
      .mockResolvedValueOnce({ data: { accessToken: "test-token", user: {}, device: {} } });

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/login",
            state: { from: { pathname: "/app/share", search: "?join=123456", hash: "#group" } },
          },
        ]}
      >
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/app/share" element={<LocationProbe />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/email address/i), { target: { value: "joiner@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /send me a code/i }));
    await screen.findByText(/code sent to/i);

    fireEvent.change(screen.getByLabelText(/6-digit code/i), { target: { value: "123456" } });
    fireEvent.click(screen.getByRole("button", { name: /verify and continue/i }));

    await waitFor(() => expect(screen.getByTestId("location")).toHaveTextContent("/app/share?join=123456#group"));
  });
});
