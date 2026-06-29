export type TokenPairDto = {
  accessToken: string;
  refreshToken: string;
};

export type AuthResultDto = TokenPairDto & {
  user: {
    id: string;
    email: string;
    username: string;
    roles: string[];
  };
};
