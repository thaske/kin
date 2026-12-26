import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Calendar, Check, Leaf, MapPin, X } from "lucide-react";
import { api, type FactWithNotes } from "../../api";
import { Badge, Button } from "../../components/ui/primitives";
import { formatDate, formatFactType } from "../../lib/utils";

export function ProfileHintsTab({
  personId,
  hints,
}: {
  personId: number;
  hints: FactWithNotes[];
}) {
  const qc = useQueryClient();

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["person", personId] });
    qc.invalidateQueries({ queryKey: ["review"] });
    qc.invalidateQueries({ queryKey: ["tree"] });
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

  if (hints.length === 0) {
    return (
      <div className="rounded-2xl border border-[#E5E0D5] bg-white p-12 text-center">
        <Leaf className="mx-auto h-8 w-8 text-[#B7DEC8]" />
        <h3 className="mt-3 font-serif text-lg font-semibold text-[#1C1917]">
          No pending hints
        </h3>
        <p className="mt-1 text-sm text-[#78716C]">
          When your research agent proposes new facts from notes or records,
          they'll appear here for review.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {hints.map((hint) => (
        <div
          key={hint.id}
          className="rounded-2xl border border-[#B7DEC8] bg-white p-5 shadow-2xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Badge tone="leaf">
                  <Leaf className="h-3 w-3" />
                  Proposed Hint
                </Badge>
                <span className="font-serif text-base font-semibold text-[#1C1917]">
                  {formatFactType(hint.type)}
                </span>
              </div>
              <p className="mt-2 text-sm font-medium text-[#1C1917]">
                {hint.value}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-3 text-xs text-[#78716C]">
                {hint.date ? (
                  <span className="inline-flex items-center gap-1">
                    <Calendar className="h-3.5 w-3.5" />
                    {formatDate(hint.date)}
                  </span>
                ) : null}
                {hint.place ? (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    {hint.place}
                  </span>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                disabled={approveMutation.isPending}
                onClick={() =>
                  approveMutation.mutate({
                    factId: hint.id,
                    confidence: "likely",
                  })
                }
              >
                <Check className="h-3.5 w-3.5" />
                Accept (Likely)
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={approveMutation.isPending}
                onClick={() =>
                  approveMutation.mutate({
                    factId: hint.id,
                    confidence: "unverified",
                  })
                }
              >
                Accept (Unverified)
              </Button>
              <Button
                variant="danger"
                size="sm"
                disabled={rejectMutation.isPending}
                onClick={() => rejectMutation.mutate(hint.id)}
              >
                <X className="h-3.5 w-3.5" />
                Ignore
              </Button>
            </div>
          </div>

          {hint.notes.length > 0 ? (
            <div className="mt-3 pt-3 border-t border-[#EFECE4] text-xs text-[#57534E]">
              Supporting sources:{" "}
              {hint.notes.map((n) => n.title || `Note #${n.id}`).join(", ")}
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
