import { describe, expect, it } from "vitest";
import { isMobileUserAgent, phoneDigits, resolveChatTarget } from "./chat-target";

describe("resolveChatTarget", () => {
  it("prefere a conversa do Inbox quando existe", () => {
    expect(
      resolveChatTarget({ conversationId: "abc", phone: "+5531999990000", mobile: false }),
    ).toEqual({ kind: "inbox", href: "/app/inbox?id=abc" });
  });

  it("sem conversa, abre o WhatsApp Web no computador", () => {
    expect(
      resolveChatTarget({ conversationId: null, phone: "+55 (31) 99999-0000", mobile: false }),
    ).toEqual({ kind: "whatsapp", href: "https://web.whatsapp.com/send?phone=5531999990000" });
  });

  it("no celular abre o app via wa.me", () => {
    expect(
      resolveChatTarget({ conversationId: null, phone: "+5531999990000", mobile: true }),
    ).toEqual({ kind: "whatsapp", href: "https://wa.me/5531999990000" });
  });

  it("sem conversa e sem telefone válido não tem destino", () => {
    expect(resolveChatTarget({ conversationId: null, phone: null, mobile: false })).toEqual({
      kind: "none",
    });
    expect(phoneDigits("123")).toBeNull();
  });

  it("detecta celular pelo user-agent", () => {
    expect(isMobileUserAgent("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)")).toBe(true);
    expect(isMobileUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe(false);
  });
});
