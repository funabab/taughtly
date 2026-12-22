interface Env {
  /** Development deployments only: public keys allowed to sign test tokens. Set as a secret. */
  DEVELOPMENT_JWKS?: string;
  /** Signs links to proof screenshots (ADR 0011). Set as a secret. Without it there are no links. */
  PROOF_LINK_KEY?: string;
  /**
   * Encrypts stored logins (ADR 0018): 32 random bytes, base64. Set as a secret. Without it, logins
   * cannot be stored and skills that sign in fail with LOGIN_MISSING.
   */
  LOGIN_KEY?: string;
  /** Origins of our own practice sites, separated by commas. Only there may a test submit (ADR 0016). */
  PRACTICE_ORIGINS?: string;
}
