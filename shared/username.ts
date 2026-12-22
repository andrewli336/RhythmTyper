// The one definition of a valid username, so signup, rename and the client's check can't disagree
const USERNAME_MIN_LENGTH = 3;
const USERNAME_MAX_LENGTH = 16;
const USERNAME_REGEX = new RegExp(`^[a-zA-Z0-9_]{${USERNAME_MIN_LENGTH},${USERNAME_MAX_LENGTH}}$`);

export { USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH, USERNAME_REGEX };
