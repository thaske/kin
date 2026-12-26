import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Calendar, Check, Leaf, MapPin, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api, type PendingReviewItem } from "../api";
import { CommandSearch } from "../components/CommandSearch";
import { TopNavBar } from "../components/NavigationChrome";
import { Button, LinkedText } from "../components/ui/primitives";
import { formatDate, formatFactType } from "../lib/utils";

function ReviewHintCard({
  item,
  busy,
  onApprove,
  onReject,
}: {
  item: PendingReviewItem;
  busy: boolean;
  onApprove: (confidence: "likely" | "unverified") => void;
  onReject: () => void;
}) {
  return (
    <article className="rounded-2xl border border-[#E5E0D5] bg-white p-5 shadow-2xs">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <Leaf className="h-4 w-4 text-[#2D6A4F]" />
            <Link
              to={`/people/${item.person_id}`}
              className="text-base font-bold tracking-tight text-[#1C1917] hover:text-[#2D6A4F]"
            >
              {item.person_name}
            </Link>
          </div>

          <div className="mt-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#78716C]">
              {formatFactType(item.type)}
            </span>
            <p className="mt-0.5 text-base font-medium text-[#1C1917]">
              {item.value}
            </p>
          </div>

          <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-[#78716C]">
            {item.date ? (
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                {formatDate(item.date)}
              </span>
            ) : null}
            {item.place ? (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                {item.place}
              </span>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="primary"
            size="sm"
            disabled={busy}
            onClick={() => onApprove("likely")}
          >
            <Check className="h-3.5 w-3.5" />
            Accept (Likely)
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={() => onApprove("unverified")}
          >
            Accept (Unverified)
          </Button>
          <Button variant="danger" size="sm" disabled={busy} onClick={onReject}>
            <X className="h-3.5 w-3.5" />
            Reject
          </Button>
        </div>
      </div>

      {item.note_body ? (
        <div className="mt-4 rounded-xl border border-[#E5E0D5] bg-[#FAF9F6] p-3.5 text-xs text-[#44403C]">
          <div className="font-semibold text-[#1C1917] [overflow-wrap:anywhere]">
            {item.note_title || `Note #${item.note_id}`}
            {item.note_source ? (
              <span className="font-normal text-[#78716C]">
                {" "}
                — <LinkedText text={item.note_source} />
              </span>
            ) : null}
          </div>
          <p className="mt-1 whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">
            <LinkedText text={item.note_body} />
          </p>
        </div>
      ) : null}
    </article>
  );
}

export function ReviewPage() {
  const qc = useQueryClient();
  const [searchOpen, setSearchOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["review"],
    queryFn: api.getReview,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["review"] });
    qc.invalidateQueries({ queryKey: ["tree"] });
    qc.invalidateQueries({ queryKey: ["people"] });
  };

  const approveMutation = useMutation({
    mutationFn: ({
      factId,
      confidence,
    }: {
      factId: number;
      confidence: "likely" | "unverified";
    }) => api.approveReview(factId, confidence),
    onSuccess: invalidate,
  });

  const rejectMutation = useMutation({
    mutationFn: (factId: number) => api.rejectReview(factId),
    onSuccess: invalidate,
  });

  const items = data?.items ?? [];

  return (
    <div className="min-h-screen bg-[#F7F5F0] pb-16">
      <TopNavBar onOpenSearch={() => setSearchOpen(true)} />

      <main className="mx-auto max-w-4xl px-4 sm:px-6 pt-8">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E6F4EC] text-[#2D6A4F]">
            <Leaf className="h-4 w-4" />
          </span>
          <h1 className="text-2xl font-bold tracking-tight text-[#1C1917]">
            Hints
          </h1>
          {items.length > 0 ? (
            <span className="rounded-full bg-[#E6F4EC] px-2 py-0.5 text-xs font-medium tabular-nums text-[#1B4332]">
              {items.length}
            </span>
          ) : null}
        </div>

        <div className="mt-6 space-y-4">
          {isLoading ? (
            <div className="rounded-2xl border border-[#E5E0D5] bg-white p-12 text-center text-sm text-[#78716C]">
              Loading hints...
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-[#E5E0D5] bg-white p-14 text-center">
              <Leaf className="mx-auto h-9 w-9 text-[#B7DEC8]" />
              <p className="mt-3 text-sm font-medium text-[#57534E]">
                No pending hints.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <ReviewHintCard
                key={`${item.fact_id}-${item.note_id ?? 0}`}
                item={item}
                busy={approveMutation.isPending || rejectMutation.isPending}
                onApprove={(confidence) =>
                  approveMutation.mutate({ factId: item.fact_id, confidence })
                }
                onReject={() => rejectMutation.mutate(item.fact_id)}
              />
            ))
          )}
        </div>
      </main>

      <CommandSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
  );
}
