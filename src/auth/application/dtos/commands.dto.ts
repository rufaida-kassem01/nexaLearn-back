export type SignupCommand = {
  username: string;
  email: string;
  password: string;
  firstName?: string;
  lastName?: string;
  clientIp?: string | null;
  userAgent?: string | null;
};

export type LoginCommand = {
  email: string;
  password: string;
  clientIp?: string | null;
  userAgent?: string | null;
};

export type RefreshCommand = {
  refreshToken: string;
  clientIp?: string | null;
  userAgent?: string | null;
};

export type LogoutCommand = {
  userId: string;
  refreshToken?: string;
  clientIp?: string | null;
  userAgent?: string | null;
};
