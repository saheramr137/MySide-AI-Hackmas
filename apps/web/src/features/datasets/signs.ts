import type { DatasetFieldType, DatasetSummary } from "@myside/contracts";
import {
  BriefcaseBusiness,
  Bug,
  Calendar,
  CircleHelp,
  Coins,
  Hash,
  House,
  Megaphone,
  Percent,
  ReceiptText,
  Table2,
  Tag,
  ToggleRight,
  Truck,
  Type,
  UserSearch,
  Wallet,
  type LucideIcon,
} from "lucide-react";

/** What kind of values a column has, for the eye. The word for it is always beside it. */
const KINDS: Record<DatasetFieldType, LucideIcon> = {
  number: Hash,
  money: Coins,
  percent: Percent,
  date: Calendar,
  boolean: ToggleRight,
  category: Tag,
  text: Type,
};

export const kindSign = (type: DatasetFieldType | null) => (type ? KINDS[type] : CircleHelp);

/** The examples are always the same ones, so each has a sign that it can be found by. */
const EXAMPLES: Record<string, LucideIcon> = {
  "example-campaigns": Megaphone,
  "example-candidates": UserSearch,
  "example-expenses": Wallet,
  "example-invoices": ReceiptText,
  "example-issues": Bug,
  "example-listings": House,
  "example-projects": BriefcaseBusiness,
  "example-shipments": Truck,
};

export const datasetSign = ({ id }: Pick<DatasetSummary, "id">) =>
  (Object.hasOwn(EXAMPLES, id) ? EXAMPLES[id] : undefined) ?? Table2;
