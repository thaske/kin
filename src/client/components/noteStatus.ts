import { Check, Inbox, type LucideIcon, Search, X } from "lucide-react";
import type { NoteStatus } from "../../shared/types";

export const NOTE_STATUSES: Array<{
  value: NoteStatus;
  icon: LucideIcon;
  iconClass: string;
  selectedClass: string;
}> = [
  {
    value: "inbox",
    icon: Inbox,
    iconClass: "text-status-inbox",
    selectedClass: "bg-status-inbox-wash text-status-inbox",
  },
  {
    value: "researching",
    icon: Search,
    iconClass: "text-status-researching",
    selectedClass: "bg-status-researching-wash text-status-researching",
  },
  {
    value: "processed",
    icon: Check,
    iconClass: "text-status-processed",
    selectedClass: "bg-status-processed-wash text-status-processed",
  },
  {
    value: "disproved",
    icon: X,
    iconClass: "text-status-disproved",
    selectedClass: "bg-status-disproved-wash text-status-disproved",
  },
];
