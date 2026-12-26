import React, { useState } from "react";
import { Link, Music, Plus, User } from "lucide-react";
import { FormField } from "@/components/forms/FormField";
import { ServerError } from "@/components/forms/ServerError";
import { SubmitButton } from "@/components/forms/SubmitButton";
import { showSavedToast } from "@/components/SavedToast";
import { postInPlace } from "@/lib/post-in-place";
import { refreshBandPage } from "@/lib/refresh-band-page";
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
  const action = `/api/bands/${encodeURIComponent(bandId)}/songs`;
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [url, setUrl] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  // A second submit would come back as a duplicate.
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(serverError);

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
      await refreshBandPage(result.page, form);
    } else {
      setError(result.message ?? "Could not add the song");
    }
    setSaving(false);
  }

  return (
    <form method="POST" action={action} className="space-y-4" onSubmit={handleSubmit} noValidate>
      <FormField
        id="song-title"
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

      <ServerError message={error} />

      <SubmitButton pendingText="Adding song..." forcedPending={saving} icon={<Plus className="size-4" />}>
        Add song
      </SubmitButton>
    </form>
  );
}
