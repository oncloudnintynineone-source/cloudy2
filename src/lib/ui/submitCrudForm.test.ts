import { describe, expect, it } from "vitest";
import type { UseFormReturnType } from "@mantine/form";

import { submitCrudForm, type CrudConfirmation } from "./submitCrudForm";

interface Values {
  name: string;
}

function fakeForm() {
  const errors: Record<string, string> = {};
  const form = {
    setFieldError: (field: string, error: string) => {
      errors[field] = error;
    },
  } as unknown as UseFormReturnType<Values>;
  return { form, errors };
}

const success = { create: "Created", update: "Updated" };

describe("submitCrudForm", () => {
  it("confirms the create copy and hands the success arm to onSuccess", async () => {
    const confirmations: CrudConfirmation[] = [];
    const errors: string[] = [];
    const { form } = fakeForm();
    let seen: unknown;
    const submit = submitCrudForm({
      form,
      isEdit: false,
      create: async () => ({ ok: true, id: "1" }),
      update: async () => ({ ok: true, id: "1" }),
      success,
      onConfirm: (c) => confirmations.push(c),
      onError: (message) => errors.push(message),
      onSuccess: (result) => {
        seen = result;
      },
    });
    await submit({ name: "A" });
    expect(confirmations).toEqual([{ title: "Created", tone: "success" }]);
    expect(errors).toEqual([]);
    expect(seen).toEqual({ ok: true, id: "1" });
  });

  it("confirms the update copy in edit mode", async () => {
    const confirmations: CrudConfirmation[] = [];
    const { form } = fakeForm();
    const submit = submitCrudForm({
      form,
      isEdit: true,
      create: async () => ({ ok: true }),
      update: async () => ({ ok: true }),
      success,
      onConfirm: (c) => confirmations.push(c),
    });
    await submit({ name: "A" });
    expect(confirmations).toEqual([{ title: "Updated", tone: "success" }]);
  });

  it("maps the returned field error onto the mapped form field", async () => {
    const confirmations: CrudConfirmation[] = [];
    const failures: string[] = [];
    const { form, errors } = fakeForm();
    const submit = submitCrudForm<Values, "label">({
      form,
      isEdit: false,
      create: async () => ({ ok: false, error: "Bad", field: "label" }),
      update: async () => ({ ok: true }),
      success,
      fieldMap: { label: "name" },
      onConfirm: (c) => confirmations.push(c),
      onError: (message) => failures.push(message),
    });
    await submit({ name: "A" });
    expect(errors).toEqual({ name: "Bad" });
    // A failure is an interruption: the red toast arm, never a confirmation.
    expect(confirmations).toEqual([]);
    expect(failures).toEqual(["Bad"]);
  });

  it("confirms warnings as a warning tone with the detail on its own line", async () => {
    const confirmations: CrudConfirmation[] = [];
    const { form } = fakeForm();
    const submit = submitCrudForm({
      form,
      isEdit: false,
      create: async () => ({ ok: true, warnings: ["One", "Two"] }),
      update: async () => ({ ok: true, warnings: [] as string[] }),
      success,
      warnings: true,
      onConfirm: (c) => confirmations.push(c),
    });
    await submit({ name: "A" });
    expect(confirmations).toEqual([{ title: "Created", detail: "One · Two", tone: "warning" }]);
  });

  it("keeps a clean success out of the warning tone when warnings are read but empty", async () => {
    const confirmations: CrudConfirmation[] = [];
    const { form } = fakeForm();
    const submit = submitCrudForm({
      form,
      isEdit: false,
      create: async () => ({ ok: true, warnings: [] as string[] }),
      update: async () => ({ ok: true, warnings: [] as string[] }),
      success,
      warnings: true,
      onConfirm: (c) => confirmations.push(c),
    });
    await submit({ name: "A" });
    expect(confirmations).toEqual([{ title: "Created", tone: "success" }]);
  });
});
