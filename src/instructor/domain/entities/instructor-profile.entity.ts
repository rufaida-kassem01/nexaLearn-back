export class InstructorProfile {
  private constructor(
    public readonly id: string,
    public readonly userId: string,
    public readonly displayName: string | null,
    public readonly bio: string | null,
    public readonly avatarUrl: string | null,
    public readonly websiteUrl: string | null,
    public readonly linkedinUrl: string | null,
    public readonly isPublic: boolean,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
  ) {}

  static create(props: {
    id: string;
    userId: string;
    displayName?: string | null;
    bio?: string | null;
    avatarUrl?: string | null;
    websiteUrl?: string | null;
    linkedinUrl?: string | null;
    isPublic?: boolean;
    createdAt?: Date;
    updatedAt?: Date;
  }): InstructorProfile {
    return new InstructorProfile(
      props.id,
      props.userId,
      props.displayName ?? null,
      props.bio ?? null,
      props.avatarUrl ?? null,
      props.websiteUrl ?? null,
      props.linkedinUrl ?? null,
      props.isPublic ?? true,
      props.createdAt ?? new Date(),
      props.updatedAt ?? new Date(),
    );
  }

  update(input: {
    displayName?: string | null;
    bio?: string | null;
    avatarUrl?: string | null;
    websiteUrl?: string | null;
    linkedinUrl?: string | null;
    isPublic?: boolean;
  }): InstructorProfile {
    return new InstructorProfile(
      this.id,
      this.userId,
      input.displayName !== undefined ? input.displayName : this.displayName,
      input.bio !== undefined ? input.bio : this.bio,
      input.avatarUrl !== undefined ? input.avatarUrl : this.avatarUrl,
      input.websiteUrl !== undefined ? input.websiteUrl : this.websiteUrl,
      input.linkedinUrl !== undefined ? input.linkedinUrl : this.linkedinUrl,
      input.isPublic !== undefined ? input.isPublic : this.isPublic,
      this.createdAt,
      new Date(),
    );
  }

  static hydrate(props: {
    id: string;
    userId: string;
    displayName: string | null;
    bio: string | null;
    avatarUrl: string | null;
    websiteUrl: string | null;
    linkedinUrl: string | null;
    isPublic: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): InstructorProfile {
    return new InstructorProfile(
      props.id,
      props.userId,
      props.displayName,
      props.bio,
      props.avatarUrl,
      props.websiteUrl,
      props.linkedinUrl,
      props.isPublic,
      props.createdAt,
      props.updatedAt,
    );
  }
}
