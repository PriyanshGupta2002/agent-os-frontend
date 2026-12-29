"use client";

import { useEffect, useState } from "react";
import { MessageSquare, ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { cn } from "cn";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

import { useFeedback, useSubmitFeedback } from "../hooks/use-feedback";
import type { FeedbackAction } from "@/features/feedback/types/feedback.types";

const ACTION_LABELS: Record<FeedbackAction, string> = {
  like: "Like",
  dislike: "Dislike",
};

export function AssistantFeedback({ messageId }: { messageId: string }) {
  const { data: feedback, isPending: loading, isError: feedbackError } =
    useFeedback(messageId);
  const submitMutation = useSubmitFeedback(messageId);

  const [commentOpen, setCommentOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState<string | null>(null);

  const selected = feedback?.action ?? null;
  const comment = commentDraft ?? (feedback?.comment ?? null);

  useEffect(() => {
    if (feedbackError) {
      toast.error("Could not load feedback for this message.");
    }
  }, [feedbackError]);

  function handleSelect(action: FeedbackAction) {
    if (selected === action && (feedback?.comment ?? null) === comment) {
      return;
    }
    submitMutation.mutate({
      action,
      comment: comment || null,
    });
  }

  function openCommentDialog() {
    setCommentDraft(null);
    setCommentOpen(true);
  }

  function handleCommentChange(value: string) {
    setCommentDraft(value);
  }

  function handleSubmitComment() {
    if (!selected) return;
    if ((feedback?.comment ?? null) === comment) {
      setCommentOpen(false);
      return;
    }
    submitMutation.mutate({
      action: selected,
      comment: comment || null,
    });
    setCommentOpen(false);
  }

  const isPending = submitMutation.isPending || loading;

  return (
    <div className="inline-flex items-center gap-0.5 rounded-full border border-border/60 bg-background/40 p-0.5">
      {(["like", "dislike"] as FeedbackAction[]).map((action) => {
        const isChosen = selected === action;
        return (
          <Button
            key={action}
            variant="ghost"
            size="icon-xs"
            disabled={isPending}
            onClick={() => handleSelect(action)}
            className={cn(
              "size-6 rounded-full transition-colors",
              isChosen
                ? action === "like"
                  ? "bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400"
                  : "bg-destructive/10 text-destructive hover:bg-destructive/15"
                : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
            aria-pressed={isChosen}
            aria-label={`${ACTION_LABELS[action]} this response`}
            title={`${ACTION_LABELS[action]} this response`}
          >
            {action === "like" ? (
              <ThumbsUp
                className="size-3.5"
                fill={isChosen ? "currentColor" : "none"}
              />
            ) : (
              <ThumbsDown
                className="size-3.5"
                fill={isChosen ? "currentColor" : "none"}
              />
            )}
          </Button>
        );
      })}

      <span className="mx-0.5 h-3.5 w-px bg-border/70" aria-hidden="true" />

      <Button
        variant="ghost"
        size="icon-xs"
        onClick={openCommentDialog}
        className={cn(
          "size-6 rounded-full transition-colors hover:bg-muted hover:text-foreground",
          comment ? "text-foreground" : "text-muted-foreground",
        )}
        aria-label="Add comment"
        title={comment ? "Edit comment" : "Add comment"}
      >
        <MessageSquare className="size-3.5" />
        {comment ? <span className="sr-only">Comment saved</span> : null}
      </Button>

      <Dialog open={commentOpen} onOpenChange={setCommentOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Response feedback</DialogTitle>
            <DialogDescription>
              {selected
                ? "Add a note to your feedback for this response."
                : "Choose Like or Dislike first, then add a note."}
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={comment ?? ""}
            onChange={(event) => handleCommentChange(event.target.value)}
            placeholder="What worked well? What could be better?"
            rows={3}
            disabled={isPending}
            aria-label="Feedback comment"
          />
          <DialogFooter>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCommentOpen(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSubmitComment}
              disabled={isPending || !selected}
            >
              Submit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
