interface Env {
  /** Development deployments only: public keys allowed to sign test tokens. Set as a secret. */
  DEVELOPMENT_JWKS?: string;
  /** Signs links to proof screenshots (ADR 0011). Set as a secret. Without it there are no links. */
  PROOF_LINK_KEY?: string;
  /** Origins of our own practice sites, separated by commas. Only there may a test submit (ADR 0015). */
  PRACTICE_ORIGINS?: string;
}
