export interface CategoryProps {
  id: bigint;
  parentId: bigint | null;
  name: string;
  slug: string;
  description: string | null;
  iconUrl: string | null;
  isActive: boolean;
  orderIndex: number;
  children?: CategoryEntity[];
}

export class CategoryEntity {
  readonly id: bigint;
  readonly parentId: bigint | null;
  readonly name: string;
  readonly slug: string;
  readonly description: string | null;
  readonly iconUrl: string | null;
  isActive: boolean;
  orderIndex: number;
  readonly children: CategoryEntity[];

  constructor(props: CategoryProps) {
    this.id = props.id;
    this.parentId = props.parentId;
    this.name = props.name;
    this.slug = props.slug;
    this.description = props.description;
    this.iconUrl = props.iconUrl;
    this.isActive = props.isActive;
    this.orderIndex = props.orderIndex;
    this.children = props.children ?? [];
  }

  activate(): void {
    this.isActive = true;
  }

  deactivate(): void {
    this.isActive = false;
  }

  updateOrder(orderIndex: number): void {
    this.orderIndex = orderIndex;
  }
}
