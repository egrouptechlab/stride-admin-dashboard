import { z } from "zod";
import { CODE_FORMAT_MESSAGE, CODE_PATTERN } from "@/lib/codes";
import { isStoredPhone } from "@/lib/phone";
import { createEnvelopeSchema, createPaginatedSchema } from "@/lib/api/contracts";
const id = z.number().int().positive();
const standard = { id, status: z.string(), is_deleted: z.boolean() };
export const userRoleSchema = z.object({
  ...standard,
  user_id: id,
  role_id: id,
  pillar_id: id.nullable(),
});
export const userSchema = z.object({
  ...standard,
  first_name: z.string(),
  middle_name: z.string().nullable(),
  last_name: z.string(),
  username: z.string(),
  email: z.string().nullable(),
  phone_number: z.string().nullable(),
  status_description: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
  created_at: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
  updated_at: z
    .string()
    .nullish()
    .transform((value) => value ?? null),
  /** The user's role grants (`include=roles`); empty for users without role access. */
  roles: z
    .array(userRoleSchema)
    .nullish()
    .transform((value) => value ?? []),
  /** Derived by the API: active role names and their scopes, e.g. "Pillar Lead, Counsellor". */
  role_names: z.string().nullish(),
  scope_names: z.string().nullish(),
});
export const roleSchema = z.object({
  ...standard,
  code: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  is_system_role: z.boolean(),
});
export const permissionSchema = z.object({
  ...standard,
  code: z.string(),
  module: z.string(),
  name: z.string(),
  description: z.string().nullable(),
});
export const rolePermissionSchema = z.object({ ...standard, role_id: id, permission_id: id });
export const pillarSchema = z.object({ id, name: z.string(), code: z.string() });
export const pillarCatalogSchema = createEnvelopeSchema(z.array(pillarSchema).nullable());
/** `GET /admin/permissions?catalog=matrix`: the roles, permissions and grants of the access grid. */
export const accessMatrixSchema = createEnvelopeSchema(
  z
    .object({
      roles: z.array(roleSchema),
      permissions: z.array(permissionSchema),
      grants: z.array(rolePermissionSchema),
    })
    .nullable()
);
/** `GET /admin/users?catalog=access`: what the Users screen needs besides its page of users. */
export const accessCatalogSchema = createEnvelopeSchema(
  z
    .object({
      pillars: z.array(pillarSchema),
      roles: z.array(roleSchema),
      permission_count: z.number().int().nullable(),
      multi_role_users: z.number().int(),
    })
    .nullable()
);
export const userListSchema = createEnvelopeSchema(createPaginatedSchema(userSchema).nullable());
export const roleListSchema = createEnvelopeSchema(createPaginatedSchema(roleSchema).nullable());
export const permissionListSchema = createEnvelopeSchema(
  createPaginatedSchema(permissionSchema).nullable()
);
export const userRoleListSchema = createEnvelopeSchema(
  createPaginatedSchema(userRoleSchema).nullable()
);
export const rolePermissionListSchema = createEnvelopeSchema(
  createPaginatedSchema(rolePermissionSchema).nullable()
);
export const userMutationSchema = createEnvelopeSchema(userSchema.nullable());
export const roleMutationSchema = createEnvelopeSchema(roleSchema.nullable());
export const permissionMutationSchema = createEnvelopeSchema(permissionSchema.nullable());
export const userRoleMutationSchema = createEnvelopeSchema(userRoleSchema.nullable());
export const rolePermissionMutationSchema = createEnvelopeSchema(rolePermissionSchema.nullable());
/** A phone number in its stored form (see `toStoredPhone`): "0712345678" for Kenya. */
const phoneNumber = z.string().trim().refine(isStoredPhone, "Enter a valid phone number");

export const userInputSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  middleName: z.string().trim().max(80).optional(),
  lastName: z.string().trim().min(1).max(80),
  username: z
    .string()
    .trim()
    .min(3)
    .max(60)
    .regex(/^[a-zA-Z0-9._-]+$/, "Use letters, numbers, dots, dashes and underscores"),
  email: z.email().max(160).optional(),
  phoneNumber: phoneNumber.optional(),
});
export const userUpdateSchema = z.object({
  id,
  firstName: z.string().trim().min(1).max(80),
  middleName: z.string().trim().max(80).nullable().optional(),
  lastName: z.string().trim().min(1).max(80),
  email: z.email().max(160).nullable().optional(),
  phoneNumber: phoneNumber.nullable().optional(),
  status: z.enum(["ACTIVE", "DISABLED", "INACTIVE"]).optional(),
});
export const roleInputSchema = z.object({
  // Codes are upper case and can't be changed later; typed lower case is accepted and upper-cased.
  code: z.string().trim().toUpperCase().min(2).max(40).regex(CODE_PATTERN, CODE_FORMAT_MESSAGE),
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).optional(),
});
export const roleUpdateSchema = z.object({
  id,
  name: z.string().trim().min(2).max(120),
  description: z.string().trim().max(500).nullable().optional(),
});
export const permissionInputSchema = z.object({
  code: z.string().trim().toUpperCase().min(2).max(60).regex(CODE_PATTERN, CODE_FORMAT_MESSAGE),
  module: z.string().trim().toUpperCase().min(2).max(40).regex(CODE_PATTERN, CODE_FORMAT_MESSAGE),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(500).optional(),
});
export const userRoleInputSchema = z.object({
  userId: id,
  roleId: id,
  pillarId: id.nullable(),
  enabled: z.boolean(),
});
export const rolePermissionInputSchema = z.object({
  roleId: id,
  permissionId: id,
  enabled: z.boolean(),
});
export const pipelineSchema = z.object({
  ...standard,
  pillar_id: id,
  name: z.string(),
  version: id,
  status_description: z.string().nullish(),
  updated_at: z.string().nullish(),
});
const optionalText = z.string().nullish();
export const stageSchema = z.object({
  ...standard,
  pipeline_id: id,
  step_no: z.number().int(),
  name: z.string(),
  description: z.string().nullable(),
  /** Set from the name when the stage is added; never changes (the field app stores it). */
  code: optionalText,
  /** Participants may skip an optional stage. */
  is_optional: z.boolean().nullish(),
  trigger_description: optionalText,
  key_activities: optionalText,
  documents_needed: optionalText,
  system_tool: optionalText,
  typical_duration: optionalText,
  completion_criteria: optionalText,
  /** The pillar a participant moves on to after this stage, if any. */
  leads_to_pillar_id: id.nullish(),
  updated_at: optionalText,
});
/** A pipeline with its stages in step order (`include=stages`); empty for writes' responses. */
export const pipelineWithStagesSchema = pipelineSchema.extend({
  stages: z
    .array(stageSchema)
    .nullish()
    .transform((value) => value ?? []),
});
export const pipelineListSchema = createEnvelopeSchema(
  createPaginatedSchema(pipelineWithStagesSchema).nullable()
);
export const stageListSchema = createEnvelopeSchema(createPaginatedSchema(stageSchema).nullable());
export const pipelineMutationSchema = createEnvelopeSchema(pipelineSchema.nullable());
export const stageMutationSchema = createEnvelopeSchema(stageSchema.nullable());
export const pipelineInputSchema = z
  .object({
    pillarId: id,
    name: z.string().trim().min(2).max(160),
    firstStage: z.string().trim().min(2).max(160),
    lastStage: z.string().trim().min(2).max(160),
  })
  .refine((value) => value.firstStage.toLowerCase() !== value.lastStage.toLowerCase());
export const stageAddSchema = z.object({
  pipelineId: id,
  name: z.string().trim().min(2).max(160),
  position: id,
});
export const stageRenameSchema = z.object({
  pipelineId: id,
  stageId: id,
  name: z.string().trim().min(2).max(160),
});
export const stageMoveSchema = z.object({
  pipelineId: id,
  stageId: id,
  direction: z.enum(["up", "down"]),
});
export const stageRemoveSchema = z.object({ pipelineId: id, stageId: id });
export const lookupTableSchema = z.enum([
  "pillar",
  "county",
  "sub_county",
  "ward",
  "donor",
  "business_sector",
  "case_type",
  "partner_institution",
  "activity_type_definition",
  "activity_topic",
]);
export type LookupTable = z.infer<typeof lookupTableSchema>;
export const lookupSchema = z.object({
  ...standard,
  updated_at: z.string().nullish(),
  name: z.string(),
  code: z.string().optional(),
  notes: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  focus_description: z.string().nullable().optional(),
  lead_user_id: id.nullable().optional(),
  /** Names the backend sends next to their ids. */
  lead_user_name: z.string().nullish(),
  county_name: z.string().nullish(),
  sub_county_name: z.string().nullish(),
  pillar_name: z.string().nullish(),
  activity_type_name: z.string().nullish(),
  county_id: id.nullable().optional(),
  sub_county_id: id.optional(),
  pillar_id: id.nullable().optional(),
  activity_type_id: id.optional(),
  sequence_no: z.number().int().optional(),
  requires_p3_prc_forms: z.boolean().optional(),
  default_route: z.string().optional(),
  institution_type: z.string().optional(),
  contact_details: z.string().nullable().optional(),
});
export const lookupListSchema = createEnvelopeSchema(
  createPaginatedSchema(lookupSchema).nullable()
);
export const lookupMutationSchema = createEnvelopeSchema(lookupSchema.nullable());
export const lookupExportSchema = createEnvelopeSchema(
  z
    .object({
      filename: z.string(),
      content: z.string(),
      totalItems: z.number().int().nonnegative(),
    })
    .nullable()
);
export const lookupActionSchema = z.object({
  table: lookupTableSchema,
  values: z.record(z.string(), z.unknown()),
});
export const lookupUpdateActionSchema = lookupActionSchema.extend({ id });
export const lookupActiveActionSchema = z.object({
  table: lookupTableSchema,
  id,
  active: z.boolean(),
  /** The row is soft-deleted, so switching it on restores it first. */
  deleted: z.boolean().optional(),
});
export const lookupExportActionSchema = z.object({
  table: lookupTableSchema,
  parentId: id.optional(),
  ids: z.array(id).max(5000),
});
