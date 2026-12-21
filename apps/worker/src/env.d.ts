interface Env {
  /** Development deployments only: public keys allowed to sign test tokens. Set as a secret. */
  DEVELOPMENT_JWKS?: string;
}
