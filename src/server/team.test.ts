import { afterEach, vi } from "vitest";
import { actingAs, createTestOwner } from "../../test/factories";
import { describe, expect, test } from "../../test/fixtures";
import { listOrganizationsOf } from "./organizations";
import { acceptInvitation, changeRole, inviteMember, listTeam, removeMember } from "./team";

vi.spyOn(console, "info").mockImplementation(() => {}); // dev email fallback
afterEach(() => vi.useRealTimers());

describe("team invites", () => {
  test("an owner invites someone and an invitee with that email joins with the given role", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    const invitee = await createTestOwner(ctx, { email: "chef@example.test" });

    const invitationId = await inviteMember(owner.ctx, { email: "Chef@Example.test", role: "editor", locale: "fr" });
    await acceptInvitation(invitee.ctx, invitationId);

    expect(await listOrganizationsOf(ctx, invitee.id)).toContainEqual(
      expect.objectContaining({ id: owner.orgId, role: "editor" }),
    );
    expect((await listTeam(owner.ctx)).invitations).toEqual([]);
  });

  async function ownerWithEditor(ctx: Parameters<typeof createTestOwner>[0]) {
    const owner = await createTestOwner(ctx);
    const editor = await createTestOwner(ctx);
    await acceptInvitation(editor.ctx, await inviteMember(owner.ctx, { email: editor.email, role: "editor", locale: "en" }));
    return { owner, editor, editorCtx: actingAs(ctx, editor.id, owner.orgId) };
  }

  test("editors cannot invite or see the team", async ({ ctx }) => {
    const { editorCtx } = await ownerWithEditor(ctx);
    await expect(inviteMember(editorCtx, { email: "x@example.test", role: "owner", locale: "en" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(listTeam(editorCtx)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  test("an invitation expires after 7 days", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    const invitee = await createTestOwner(ctx);
    const id = await inviteMember(owner.ctx, { email: invitee.email, role: "editor", locale: "en" });

    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 8 * 86_400_000);

    await expect(acceptInvitation(invitee.ctx, id)).rejects.toMatchObject({ code: "INVITATION_INVALID" });
  });

  test("only the invited email can accept", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    const stranger = await createTestOwner(ctx);
    const id = await inviteMember(owner.ctx, { email: "someone-else@example.test", role: "owner", locale: "en" });

    await expect(acceptInvitation(stranger.ctx, id)).rejects.toMatchObject({ code: "EMAIL_MISMATCH" });
  });

  test("an invitation can be used only once", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    const invitee = await createTestOwner(ctx);
    const id = await inviteMember(owner.ctx, { email: invitee.email, role: "editor", locale: "en" });
    await acceptInvitation(invitee.ctx, id);

    await expect(acceptInvitation(invitee.ctx, id)).rejects.toMatchObject({ code: "INVITATION_INVALID" });
  });

  test("accepting a second invitation to the same organization is refused", async ({ ctx }) => {
    const owner = await createTestOwner(ctx);
    const invitee = await createTestOwner(ctx);
    const first = await inviteMember(owner.ctx, { email: invitee.email, role: "owner", locale: "en" });
    const second = await inviteMember(owner.ctx, { email: invitee.email, role: "owner", locale: "en" });
    await acceptInvitation(invitee.ctx, first);

    await expect(acceptInvitation(invitee.ctx, second)).rejects.toMatchObject({ code: "ALREADY_MEMBER" });
    expect((await listTeam(owner.ctx)).members.filter((m) => m.userId === invitee.id)).toHaveLength(1);
  });

  test("inviting an existing member is refused", async ({ ctx }) => {
    const { owner, editor } = await ownerWithEditor(ctx);
    await expect(inviteMember(owner.ctx, { email: editor.email, role: "owner", locale: "en" })).rejects.toMatchObject({ code: "ALREADY_MEMBER" });
  });
});

describe("roles and removal", () => {
  async function setup(ctx: Parameters<typeof createTestOwner>[0]) {
    const owner = await createTestOwner(ctx);
    const editor = await createTestOwner(ctx);
    await acceptInvitation(editor.ctx, await inviteMember(owner.ctx, { email: editor.email, role: "editor", locale: "en" }));
    const memberIdOf = async (userId: string) => (await listTeam(owner.ctx)).members.find((m) => m.userId === userId)!.id;
    return { owner, editor, editorCtx: actingAs(ctx, editor.id, owner.orgId), memberIdOf };
  }

  test("an owner can promote an editor, who then gets owner powers", async ({ ctx }) => {
    const { owner, editor, editorCtx, memberIdOf } = await setup(ctx);
    await changeRole(owner.ctx, { memberId: await memberIdOf(editor.id), role: "owner" });
    await expect(listTeam(editorCtx)).resolves.toBeDefined();
  });

  test("an owner can remove a member", async ({ ctx }) => {
    const { owner, editor, memberIdOf } = await setup(ctx);
    await removeMember(owner.ctx, await memberIdOf(editor.id));
    expect((await listOrganizationsOf(ctx, editor.id)).map((o) => o.id)).not.toContain(owner.orgId);
  });

  test("the last owner can be neither demoted nor removed", async ({ ctx }) => {
    const { owner, memberIdOf } = await setup(ctx);
    const ownerMemberId = await memberIdOf(owner.id);
    await expect(changeRole(owner.ctx, { memberId: ownerMemberId, role: "editor" })).rejects.toMatchObject({ code: "LAST_OWNER" });
    await expect(removeMember(owner.ctx, ownerMemberId)).rejects.toMatchObject({ code: "LAST_OWNER" });
  });

  test("editors cannot change roles or remove members", async ({ ctx }) => {
    const { owner, editorCtx, memberIdOf } = await setup(ctx);
    const ownerMemberId = await memberIdOf(owner.id);
    await expect(changeRole(editorCtx, { memberId: ownerMemberId, role: "editor" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(removeMember(editorCtx, ownerMemberId)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  test("an owner cannot touch members of another organization", async ({ ctx }) => {
    const { editor, memberIdOf } = await setup(ctx);
    const outsider = await createTestOwner(ctx);
    await expect(removeMember(outsider.ctx, await memberIdOf(editor.id))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
