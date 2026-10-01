/** Hashes the passwords consumers choose. */
export interface PasswordHasher {
  hash(password: string): Promise<string>;

  /**
   * Whether `password` matches `stored`. With no stored hash it still spends
   * the time a real comparison would and answers false, so a login for an
   * account that does not exist takes as long as one with a wrong password.
   */
  verify(password: string, stored: string | null): Promise<boolean>;
}
