import React, { useEffect, useRef, useState } from "react";
import { Link, Music, Plus, User } from "lucide-react";
import { FormField } from "@/components/forms/FormField";
import { ServerError } from "@/components/forms/ServerError";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { SONG_ARTIST_ERROR, SONG_TITLE_ERROR, SONG_URL_ERROR } from "@/lib/services/songs";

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
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [url, setUrl] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  // useFormStatus does not report a plain POST, and a second submit would come back as a duplicate.
  const [submitted, setSubmitted] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    // On a phone the form is below the pool, so a refusal would otherwise be off screen.
    if (serverError) formRef.current?.scrollIntoView({ block: "nearest" });
  }, [serverError]);

  useEffect(() => {
    // The Back button can restore this page with its old state.
    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted) setSubmitted(false);
    }
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      window.removeEventListener("pageshow", handlePageShow);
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

  function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    if (validate()) {
      setSubmitted(true);
    } else {
      event.preventDefault();
    }
  }

  return (
    <form
      ref={formRef}
      method="POST"
      action={`/api/bands/${encodeURIComponent(bandId)}/songs`}
      className="space-y-4"
      onSubmit={handleSubmit}
      noValidate
    >
      <FormField
        id="song-title"
        name="title"
        label="Title"
        value={title}
        onChange={(value) => {
          setTitle(value);
          if (errors.title) setErrors((prev) => ({ ...prev, title: undefined }));
        }}
        placeholder="Song title"
        error={errors.title}
        icon={<Music className="size-4" />}
      />

      <FormField
        id="song-artist"
        name="artist"
        label="Artist"
        value={artist}
        onChange={(value) => {
          setArtist(value);
          if (errors.artist) setErrors((prev) => ({ ...prev, artist: undefined }));
        }}
        placeholder="Artist or band"
        error={errors.artist}
        icon={<User className="size-4" />}
      />

      <FormField
        id="song-url"
        name="url"
        type="url"
        label="Link"
        value={url}
        onChange={(value) => {
          setUrl(value);
          if (errors.url) setErrors((prev) => ({ ...prev, url: undefined }));
        }}
        placeholder="https://"
        error={errors.url}
        icon={<Link className="size-4" />}
      />

      <ServerError message={serverError} />

      <SubmitButton pendingText="Adding song..." forcedPending={submitted} icon={<Plus className="size-4" />}>
        Add song
      </SubmitButton>
    </form>
  );
}
