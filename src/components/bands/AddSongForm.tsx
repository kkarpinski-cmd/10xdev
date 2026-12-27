import React, { useEffect, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";
import { Link, Music, Plus, User } from "lucide-react";
import { FormField } from "@/components/forms/FormField";
import { ServerError } from "@/components/forms/ServerError";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { showSavedToast } from "@/components/SavedToast";
import { Button } from "@/components/ui/button";
import { postInPlace } from "@/lib/post-in-place";
import { refreshBandPage } from "@/lib/refresh-band-page";
import { SONG_ARTIST_ERROR, SONG_TITLE_ERROR, SONG_URL_ERROR } from "@/lib/services/songs";
import { cn } from "@/lib/utils";

const FORM_ID = "add-song-form";
const TITLE_ID = "song-title";
/** The container of this form on the band page. Links and refused saves without JavaScript lead to it. */
const FORM_HASH = "#song-form";

// Only ASCII whitespace is refused here; the database decides about the rest.
const URL_PATTERN = /^https?:\/\/[^ \t\n\v\f\r/?#][^ \t\n\v\f\r]*$/i;

/** Counts code points, like `char_length` in the database. */
function trimmedLength(value: string): number {
  return Array.from(value.trim()).length;
}

function hasValidLength(value: string): boolean {
  const length = trimmedLength(value);
  return length >= 1 && length <= 200;
}

function subscribeToHash(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
  };
}

/** A hidden field cannot take the focus, and a phone shows its keyboard only for a focus inside the tap itself. */
function openAndFocus(open: () => void): void {
  flushSync(open);
  document.getElementById(TITLE_ID)?.focus({ preventScroll: true });
}

interface Errors {
  title?: string;
  artist?: string;
  url?: string;
}

interface Props {
  bandId: string;
  serverError?: string | null;
}

export default function AddSongForm({ bandId, serverError }: Props) {
  const action = `/api/bands/${encodeURIComponent(bandId)}/songs`;
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [url, setUrl] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  // A second submit would come back as a duplicate.
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(serverError);
  // Only a phone hides the form. `null` until the person opens or closes it; until then the address decides.
  const [openedByHand, setOpenedByHand] = useState<boolean | null>(serverError ? true : null);
  const linked = useSyncExternalStore(
    subscribeToHash,
    () => window.location.hash === FORM_HASH,
    () => false,
  );
  const open = openedByHand ?? linked;

  useEffect(() => {
    // The link to this form is in a region that gets replaced, so the listener is on the document.
    function handleClick(event: MouseEvent) {
      if (event.ctrlKey || event.metaKey || event.shiftKey || !(event.target instanceof Element)) return;
      if (!event.target.closest(`a[href="${FORM_HASH}"]`)) return;
      // The browser's own jump would take the focus away from the field.
      event.preventDefault();
      openAndFocus(() => {
        setOpenedByHand(true);
      });
      document.querySelector(FORM_HASH)?.scrollIntoView();
    }
    document.addEventListener("click", handleClick);
    return () => {
      document.removeEventListener("click", handleClick);
    };
  }, []);

  function validate() {
    const next: Errors = {};
    if (!hasValidLength(title)) next.title = SONG_TITLE_ERROR;
    if (!hasValidLength(artist)) next.artist = SONG_ARTIST_ERROR;
    if (!URL_PATTERN.test(url.trim()) || trimmedLength(url) > 2048) next.url = SONG_URL_ERROR;
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!validate()) return;

    const form = event.currentTarget;
    setSaving(true);
    setError(null);
    const result = await postInPlace(action, { title, artist, url }, bandId, "songError");
    if (result.status === "saved") {
      setTitle("");
      setArtist("");
      setUrl("");
      showSavedToast(`Song added: ${title.trim()}`);
      refreshBandPage(result.page, form);
    } else {
      setError(result.message ?? "Could not add the song");
    }
    flushSync(() => {
      setSaving(false);
    });
    // The button was disabled during the save, and a disabled button loses the focus.
    if (document.activeElement === document.body) {
      form.querySelector<HTMLButtonElement>("button[type=submit]")?.focus({ preventScroll: true });
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <Button
        type="button"
        variant="outline"
        className="h-11 w-full lg:hidden noscript:hidden"
        aria-expanded={open}
        aria-controls={FORM_ID}
        onClick={() => {
          if (open) {
            setOpenedByHand(false);
          } else {
            openAndFocus(() => {
              setOpenedByHand(true);
            });
          }
        }}
      >
        <Plus className="size-4" />
        Add a song
      </Button>

      <form
        id={FORM_ID}
        method="POST"
        action={action}
        aria-label="Add a song"
        className={cn("flex flex-col gap-4", !open && "max-lg:hidden noscript:flex")}
        onSubmit={handleSubmit}
        noValidate
      >
        {/* Aligned to the top from lg, so an error under one field does not move the others. */}
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:gap-3">
          <div className="min-w-0 lg:flex-1">
            <FormField
              id={TITLE_ID}
              name="title"
              label="Title"
              value={title}
              onChange={(value) => {
                setTitle(value);
                setError(null);
                if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
              }}
              placeholder="Song title"
              error={errors.title}
              icon={<Music className="size-4" />}
            />
          </div>

          <div className="min-w-0 lg:flex-1">
            <FormField
              id="song-artist"
              name="artist"
              label="Artist"
              value={artist}
              onChange={(value) => {
                setArtist(value);
                setError(null);
                if (errors.artist) setErrors((prev) => ({ ...prev, artist: undefined }));
              }}
              placeholder="Artist or band"
              error={errors.artist}
              icon={<User className="size-4" />}
            />
          </div>

          <div className="min-w-0 lg:flex-1">
            <FormField
              id="song-url"
              name="url"
              type="url"
              label="Link"
              value={url}
              onChange={(value) => {
                setUrl(value);
                setError(null);
                if (errors.url) setErrors((prev) => ({ ...prev, url: undefined }));
              }}
              placeholder="https://"
              error={errors.url}
              icon={<Link className="size-4" />}
            />
          </div>

          {/* The margin is the height of a label. The fixed width keeps the fields still while the text changes. */}
          <div className="lg:mt-6 lg:w-34 lg:shrink-0">
            <SubmitButton
              pendingText="Adding..."
              forcedPending={saving}
              variant="outline"
              icon={<Plus className="size-4" />}
            >
              Add song
            </SubmitButton>
          </div>
        </div>

        <ServerError message={error} />
      </form>
    </div>
  );
}
