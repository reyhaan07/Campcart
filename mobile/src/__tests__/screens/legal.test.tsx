/// <reference types="node" />
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { mockParams, mockRouter, resetMocks } from "@/testing/screenMocks";
import content from "@/content/legal.json";
import Legal from "@/app/legal";

jest.mock("expo-router", () => {
  const m = require("@/testing/screenMocks");
  return { router: m.mockRouter, useLocalSearchParams: () => m.mockParams.current, Stack: { Screen: () => null } };
});
jest.mock("@expo/vector-icons", () => ({ Ionicons: () => null }));

const docs = Object.values(content.docs);

describe("Policies and instructions", () => {
  beforeEach(() => resetMocks());

  it("names the college as operator and gives a contact in every policy", () => {
    expect(content.operator).toMatch(/Gnanamani College of Technology/);
    for (const key of ["privacy", "terms", "delete"] as const) {
      expect(JSON.stringify(content.docs[key])).toContain(content.contact.email);
    }
    // Google requires the Limited Use statement in the privacy policy of apps using Google sign-in.
    expect(JSON.stringify(content.docs.privacy)).toContain("Limited Use requirements");
  });

  it("shows the requested document, numbering steps", async () => {
    mockParams.current = { doc: "help" };
    await render(<Legal />);
    expect(screen.getByText(content.docs.help.intro)).toBeTruthy();
    expect(screen.getAllByText("1.").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Last updated/)).toBeNull();
  });

  it("falls back to the privacy policy and links to the other documents", async () => {
    mockParams.current = { doc: "nonsense" };
    await render(<Legal />);
    expect(screen.getByText(`Last updated ${content.updated}`)).toBeTruthy();
    fireEvent.press(screen.getByText("Delete your account"));
    expect(mockRouter.replace).toHaveBeenCalledWith({ pathname: "/legal", params: { doc: "delete" } });
  });

  it("builds a plain HTML page for each document", () => {
    const out = mkdtempSync(join(tmpdir(), "legal-"));
    execFileSync("node", [join(__dirname, "../../../scripts/build-legal-pages.mjs"), out]);
    for (const d of docs) {
      const html = readFileSync(join(out, `${d.path}.html`), "utf8");
      expect(html).toContain(`<h1>${d.title}</h1>`);
      expect(html).toContain(`<link rel="canonical" href="${content.site}/${d.path}">`);
      for (const s of d.sections) expect(html).toContain(s.h.replace(/&/g, "&amp;"));
      expect(html).toContain(`href="mailto:${content.contact.email}"`);
    }
  });
});
