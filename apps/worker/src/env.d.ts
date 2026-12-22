interface Env {
  /** Development deployments only: public keys allowed to sign test tokens. Set as a secret. */
  DEVELOPMENT_JWKS?: string;
  /** Signs links to proof screenshots (ADR 0011). Set as a secret. Without it there are no links. */
  PROOF_LINK_KEY?: string;
}
