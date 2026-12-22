import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ashiqDetail, linkedHava, page } from "../test/fixtures";
import { mockApi } from "../test/mockApi";
import { renderWithApp } from "../test/render";
import { AshiqPage } from "./AshiqPage";

const ui = (
  <Routes>
    <Route path="/ashiq/:slug" element={<AshiqPage />} />
  </Routes>
);

const detail = ashiqDetail("numune-asiq-2", "Nümunə aşıq 2", {
  teachers: [
    {
      slug: "numune-asiq-1",
      displayName: "Nümunə aşıq 1",
      glyph: "Ə",
      sourceStatus: "checking",
      isSample: true,
      relation: "teacher_of",
      relationStatus: "checking",
    },
  ],
  students: [
    {
      slug: "numune-asiq-4",
      displayName: "Nümunə aşıq 4",
      glyph: "İ",
      sourceStatus: "confirmed",
      isSample: true,
      relation: "teacher_of",
      relationStatus: "confirmed",
    },
  ],
  counts: {
    poems: 0,
    havas: 3,
    media: 0,
    publications: 0,
    sources: 0,
    links: 2,
  },
});

describe("AshiqPage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows facts, teacher → student links and unknowns as unknown", async () => {
    mockApi({ "/ashiqs/numune-asiq-2": detail });
    renderWithApp(ui, { route: "/ashiq/numune-asiq-2" });
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe(
      "Nümunə aşıq 2",
    );
    const facts = screen.getByRole("complementary", { name: "Qısa məlumat" });
    expect(within(facts).getByText("Məlum deyil")).toBeTruthy(); // life years are null
    expect(
      within(facts)
        .getByRole("link", { name: /Nümunə aşıq 1$/ })
        .getAttribute("href"),
    ).toBe("/ashiq/numune-asiq-1");
    expect(
      within(facts)
        .getByRole("link", { name: /Nümunə aşıq 4$/ })
        .getAttribute("href"),
    ).toBe("/ashiq/numune-asiq-4");
    expect(
      screen.getByText("Bioqrafiya elmi redaksiya tərəfindən hazırlanır."),
    ).toBeTruthy();
  });

  it("keeps created, performed and attributed havas apart", async () => {
    mockApi({
      "/ashiqs/numune-asiq-2": detail,
      "/ashiqs/numune-asiq-2/havas": page([
        linkedHava("a", "Hava A", "performed"),
        linkedHava("b", "Hava B", "created"),
        linkedHava("c", "Hava C", "attributed"),
      ]),
    });
    renderWithApp(ui, { route: "/ashiq/numune-asiq-2" });
    await userEvent.click(await screen.findByRole("tab", { name: /Havalar/ }));
    expect(screen.getByTestId("location").textContent).toBe(
      "/ashiq/numune-asiq-2?tab=havalar",
    );
    const created = await screen.findByRole("region", {
      name: "Yaratdığı havalar",
    });
    expect(within(created).getByRole("link").textContent).toBe("Hava B");
    expect(
      within(
        screen.getByRole("region", { name: "İfa etdiyi havalar" }),
      ).getByRole("link").textContent,
    ).toBe("Hava A");
    expect(
      within(
        screen.getByRole("region", { name: "Ona aid edilən havalar" }),
      ).getByRole("link").textContent,
    ).toBe("Hava C");
  });

  it("moves between tabs with arrow keys", async () => {
    mockApi({
      "/ashiqs/numune-asiq-2": detail,
      "/ashiqs/numune-asiq-2/havas": page([]),
    });
    renderWithApp(ui, { route: "/ashiq/numune-asiq-2" });
    const bio = await screen.findByRole("tab", { name: "Bioqrafiya" });
    bio.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(document.activeElement?.textContent).toContain("Havalar");
    expect(
      await screen.findByText("Bu bölmədə hələ material yoxdur."),
    ).toBeTruthy();
  });

  it("shows 404 for an unknown ashiq", async () => {
    mockApi({});
    renderWithApp(ui, { route: "/ashiq/yoxdur" });
    expect((await screen.findByRole("heading", { level: 1 })).textContent).toBe(
      "404",
    );
  });

  it("shows an error with retry", async () => {
    mockApi({ "/ashiqs/numune-asiq-2": { status: 500 } });
    renderWithApp(ui, { route: "/ashiq/numune-asiq-2" });
    expect((await screen.findByRole("alert")).textContent).toContain(
      "Məlumat yüklənmədi.",
    );
  });
});
