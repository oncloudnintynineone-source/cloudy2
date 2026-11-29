/**
 * The shared submit branch of an admin CRUD form: pick create/update by mode,
 * confirm the entity-specific outcome (the Toast Notification, in its warning
 * tone when the action reports warnings), map a returned field error back onto
 * the matching form input, and hand the success arm to the caller (the
 * event-type migration hint, a department's optimistic row patch).
 *
 * The control flow is extracted; the form values, validation and fields stay in
 * each caller. The two notification arms are injectable so the branch is
 * unit-tested: an outcome is a confirmation, an interruption is a red toast —
 * the same boundary every other surface keeps (docs/toast-notification.md §1.1).
 */

import { notifications } from "@mantine/notifications";
import type { UseFormReturnType } from "@mantine/form";

import { showToastNotification } from "@/components/ToastNotification";
import type { ActionOk, ActionResult } from "@/lib/actions/result";
import type { ToastTone } from "@/lib/ui/toastModel";

/** A successful write, shaped for the confirmation surface. */
export interface CrudConfirmation {
  /** What happened ("Department updated"). */
  title: string;
  /** Joined warnings — what did *not* happen, on the secondary line. */
  detail?: string;
  tone: ToastTone;
}

export interface SubmitCrudFormOptions<
  TValues extends object,
  F extends string,
  TExtra extends object = Record<never, never>,
> {
  form: UseFormReturnType<TValues>;
  isEdit: boolean;
  create: (values: TValues) => Promise<ActionResult<TExtra, F>>;
  update: (values: TValues) => Promise<ActionResult<TExtra, F>>;
  /** Confirmation copy per mode. */
  success: { create: string; update: string };
  /** Action field name → form field name; identity when omitted. */
  fieldMap?: Partial<Record<F, keyof TValues>>;
  /** Success side-channel (migration hint, optimistic patch, close). */
  onSuccess?: (result: ActionOk<TExtra>, values: TValues) => void;
  /** Read `warnings` from the success arm and confirm them as a warning. */
  warnings?: boolean;
  /** Outcome arm. Default: the Toast Notification. */
  onConfirm?: (confirmation: CrudConfirmation) => void;
  /** Interruption arm. Default: a red Mantine toast. */
  onError?: (message: string) => void;
}

export function submitCrudForm<
  TValues extends object,
  F extends string,
  TExtra extends object = Record<never, never>,
>(
  options: SubmitCrudFormOptions<TValues, F, TExtra>,
): (values: TValues) => Promise<void> {
  const confirm =
    options.onConfirm ??
    (({ title, detail, tone }) => showToastNotification({ title, detail, tone }));
  const fail = options.onError ?? ((message) => notifications.show({ color: "red", message }));

  return async (values) => {
    const result = options.isEdit ? await options.update(values) : await options.create(values);

    if (result.ok) {
      const title = options.isEdit ? options.success.update : options.success.create;
      const warnings = options.warnings
        ? (result as { warnings?: string[] }).warnings
        : undefined;
      if (warnings && warnings.length > 0) {
        confirm({ title, detail: warnings.join(" · "), tone: "warning" });
      } else {
        confirm({ title, tone: "success" });
      }
      options.onSuccess?.(result, values);
      return;
    }

    const formField = result.field
      ? (options.fieldMap?.[result.field] ?? result.field)
      : undefined;
    if (formField !== undefined) {
      type FormField = Parameters<UseFormReturnType<TValues>["setFieldError"]>[0];
      options.form.setFieldError(formField as FormField, result.error);
    }
    fail(result.error);
  };
}
