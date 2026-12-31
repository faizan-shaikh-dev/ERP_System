export const loginSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['username', 'password'],
    properties: {
      username: { type: 'string', minLength: 1, maxLength: 100 },
      password: { type: 'string', minLength: 1, maxLength: 1024 },
    },
  },
};

export const updateProfileSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['displayName'],
    properties: {
      displayName: { type: 'string', minLength: 1, maxLength: 200 },
      email: { type: ['string', 'null'], maxLength: 254 },
      phone: { type: ['string', 'null'], maxLength: 32 },
    },
  },
};

export const changePasswordSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['currentPassword', 'newPassword'],
    properties: {
      currentPassword: { type: 'string', minLength: 1, maxLength: 1024 },
      newPassword: { type: 'string', minLength: 8, maxLength: 1024 },
    },
  },
};

export const regenerateRecoveryCodesSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['currentPassword'],
    properties: {
      currentPassword: { type: 'string', minLength: 1, maxLength: 1024 },
    },
  },
};

export const requestPasswordResetOtpSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['identifier'],
    properties: {
      identifier: { type: 'string', minLength: 1, maxLength: 254 },
    },
  },
};

export const resetPasswordWithOtpSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['identifier', 'otp', 'newPassword'],
    properties: {
      identifier: { type: 'string', minLength: 1, maxLength: 254 },
      otp: { type: 'string', pattern: '^[0-9]{6}$' },
      newPassword: { type: 'string', minLength: 8, maxLength: 1024 },
    },
  },
};

export const resetPasswordWithRecoveryCodeSchema = {
  body: {
    type: 'object',
    additionalProperties: false,
    required: ['username', 'recoveryCode', 'newPassword'],
    properties: {
      username: { type: 'string', minLength: 1, maxLength: 100 },
      recoveryCode: { type: 'string', minLength: 10, maxLength: 64 },
      newPassword: { type: 'string', minLength: 8, maxLength: 1024 },
    },
  },
};
