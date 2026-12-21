// Canonical declarative skill contract and its validation. See docs/skill-spec.md.
export { canonicalJson } from './canonical-json.js';
export { type InputIssue, validateInputs } from './inputs.js';
export {
  type InputProperty,
  type InputSchema,
  inputSchemaSchema,
  type SkillContract,
  type SkillEffect,
  type SkillRecord,
  type SkillStatus,
  type SkillTest,
  skillContractSchema,
  skillEffectSchema,
  skillRecordSchema,
  skillStatusSchema,
  skillTestSchema,
} from './record.js';
