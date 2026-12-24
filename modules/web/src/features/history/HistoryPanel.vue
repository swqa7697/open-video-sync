<script setup lang="ts">
import {
  computed,
  nextTick,
  onMounted,
  onUnmounted,
  ref,
  useId,
  watch,
} from 'vue';

import FormFeedback from '../../components/FormFeedback.vue';
import Icon from '../../components/Icon.vue';
import { i18n, t, translate, type Message } from '../../i18n';
import { ageError, agePlayURL, loadCatalog } from '../../player/age/catalog';
import { HelperBridge, HelperError } from '../../player/bilibili/bridge';
import { sameEpisode, type EpisodeIdentity } from '../../player/online';
import { useHistoryStore } from '../../stores/history';
import { useIdentityStore } from '../../stores/identity';
import { historyVideoURL, type HistoryVideo } from '../../transport/history';

const props = withDefaults(
  defineProps<{
    current?: EpisodeIdentity | undefined;
    canSelect?: boolean;
  }>(),
  { canSelect: true },
);
const emit = defineEmits<{ select: [video: HistoryVideo]; current: [] }>();
const history = useHistoryStore();
const identity = useIdentityStore();
const query = ref('');
const confirmingClear = ref(false);
const copyNotice = ref<'history.copied' | 'history.selectLink' | ''>('');
const copyURL = ref('');
const manualLink = ref<HTMLInputElement>();
const id = useId();
const resolving = ref(false);
const mediaError = ref<Message | ''>('');
const openURL = ref('');
let lookup: HelperBridge | undefined;
let popup: Window | null = null;
let lookupGeneration = 0;
function cancelLookup(): void {
  lookupGeneration++;
  lookup?.close(2, false);
  lookup = undefined;
  popup?.close();
  popup = null;
  resolving.value = false;
  copyURL.value = openURL.value = copyNotice.value = mediaError.value = '';
}
watch(() => identity.session?.identity.identityId, cancelLookup, {
  flush: 'sync',
});
onUnmounted(cancelLookup);
function videoTitle(video: HistoryVideo): string {
  return video.title || (video.kind === 'age' ? video.seriesId : video.bvid);
}
const filtered = computed(() => {
  const words = query.value.trim().toLocaleLowerCase().split(/\s+/);
  return history.entries.filter(({ video }) => {
    const identifiers =
      video.kind === 'age'
        ? `AGE TV AGE动漫 ${video.seriesId} ${video.sourceKey} ${video.episode}`
        : `Bilibili 哔哩哔哩 ${video.bvid} ${video.episodeId ? `ep${video.episodeId}` : ''}`;
    const text =
      `${video.title} ${video.episodeTitle} ${identifiers}`.toLocaleLowerCase();
    return words.every((word) => text.includes(word));
  });
});
const formatDate = computed(
  () =>
    new Intl.DateTimeFormat(i18n.global.locale.value, {
      dateStyle: 'medium',
      timeStyle: 'short',
    }),
);
function choose(video: HistoryVideo): void {
  if (sameEpisode(props.current, video)) emit('current');
  else if (props.canSelect) emit('select', video);
}
async function clear(): Promise<void> {
  await history.clear();
  if (!history.error) confirmingClear.value = false;
}
async function changeRecording(event: Event): Promise<void> {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  await history.setRecording(input.checked);
  input.checked = history.recordingEnabled;
}
function selectLink(event: FocusEvent): void {
  if (event.target instanceof HTMLInputElement) event.target.select();
}
// Resolve only the requested link. Source numbers may change between visits.
async function follow(
  video: HistoryVideo,
  action: 'copy' | 'open',
): Promise<void> {
  if (resolving.value) return;
  cancelLookup();
  const generation = lookupGeneration;
  let url: string;
  if (video.kind === 'age') {
    const bridge = new HelperBridge();
    lookup = bridge;
    resolving.value = true;
    try {
      if (action === 'open') {
        popup = window.open('about:blank', '_blank');
        if (popup) popup.opener = null;
      }
      await bridge.hello(true);
      const catalog = await loadCatalog(bridge, video.seriesId);
      if (lookup !== bridge) return;
      const source = catalog.sources.find(
        (item) => item.sourceKey === video.sourceKey,
      );
      if (!source?.episodes.some((item) => item.episode === video.episode))
        throw new HelperError('media-changed');
      url = agePlayURL(video.seriesId, source.source, video.episode);
      if (action === 'open') {
        if (popup && !popup.closed) popup.location.replace(url);
        else openURL.value = url;
        popup = null;
        return;
      }
    } catch (reason) {
      if (lookup === bridge) {
        popup?.close();
        popup = null;
        mediaError.value = ageError(reason);
      }
      return;
    } finally {
      bridge.close(2, false);
      if (lookup === bridge) {
        resolving.value = false;
        lookup = undefined;
      }
    }
  } else url = historyVideoURL(video);
  try {
    if (!navigator.clipboard) throw new Error('unavailable');
    await navigator.clipboard.writeText(url);
    if (generation === lookupGeneration) copyNotice.value = 'history.copied';
  } catch {
    if (generation !== lookupGeneration) return;
    copyURL.value = url;
    copyNotice.value = 'history.selectLink';
    await nextTick();
    manualLink.value?.focus();
    manualLink.value?.select();
  }
}
function enter(event: KeyboardEvent): void {
  event.stopPropagation();
  // A search or manual-copy field inside the replacement form must never submit it.
  if (event.target instanceof HTMLInputElement) event.preventDefault();
}
onMounted(() => void history.load());
</script>

<template>
  <section
    class="watch-history"
    :aria-label="t('history.title')"
    @keydown.enter="enter"
  >
    <div class="history-toolbar">
      <label class="history-recording">
        <input
          type="checkbox"
          :checked="history.recordingEnabled"
          :disabled="history.saving || history.loading"
          @change="changeRecording"
        />
        {{ t('history.recording') }}
      </label>
      <button
        type="button"
        class="quiet icon-button"
        :aria-label="t('history.refresh')"
        :title="t('history.refresh')"
        :disabled="history.loading || history.saving"
        @click="history.load()"
      >
        <Icon name="replay" :size="17" />
      </button>
      <button
        type="button"
        class="quiet history-clear"
        :disabled="!history.entries.length || history.loading || history.saving"
        @click="confirmingClear = !confirmingClear"
      >
        {{ t('history.clear') }}
      </button>
    </div>
    <div v-if="confirmingClear" class="history-confirm" role="group">
      <p>{{ t('history.clearConfirm') }}</p>
      <div class="actions">
        <button type="button" class="quiet" @click="confirmingClear = false">
          {{ t('common.cancel') }}
        </button>
        <button type="button" :disabled="history.saving" @click="clear">
          {{ t('history.clear') }}
        </button>
      </div>
    </div>
    <label :for="id" class="visually-hidden">{{ t('history.search') }}</label>
    <input
      :id="id"
      v-model="query"
      type="search"
      autocomplete="off"
      :placeholder="t('history.search')"
    />
    <FormFeedback
      reserve
      :text="
        resolving
          ? t('history.resolving')
          : translate(history.error || mediaError)
      "
      :tone="resolving ? 'hint' : 'error'"
    />
    <a v-if="openURL" :href="openURL" target="_blank" rel="noreferrer">{{
      t('history.openLink')
    }}</a>
    <div class="history-results" :aria-busy="history.loading">
      <p v-if="history.loading && !history.entries.length" role="status">
        {{ t('history.loading') }}
      </p>
      <p v-else-if="!filtered.length" class="history-empty" role="status">
        {{ t(history.entries.length ? 'history.noResults' : 'history.empty') }}
      </p>
      <ol v-else class="history-list">
        <li v-for="entry in filtered" :key="entry.entryId">
          <button
            type="button"
            class="quiet history-video"
            :disabled="!canSelect && !sameEpisode(current, entry.video)"
            :aria-current="
              sameEpisode(current, entry.video) ? 'true' : undefined
            "
            @click="choose(entry.video)"
          >
            <span class="history-video-title" :title="entry.video.title">
              {{ videoTitle(entry.video) }}
            </span>
            <span class="history-episode" :title="entry.video.episodeTitle">
              {{
                entry.video.kind === 'age'
                  ? t('media.age')
                  : t('media.bilibili')
              }}
              ·
              <template v-if="entry.video.kind === 'age'">
                {{
                  entry.video.episodeTitle ||
                  t('age.episodeNumber', { episode: entry.video.episode })
                }}
                · {{ entry.video.sourceKey }}
              </template>
              <template v-else>
                {{ entry.video.episodeTitle }}
                <span v-if="entry.video.episodeTitle" aria-hidden="true">
                  ·
                </span>
                {{
                  entry.video.episodeId
                    ? `EP ${entry.video.episodeId}`
                    : t('player.part', { part: entry.video.part })
                }}
              </template>
            </span>
            <span class="history-time">
              <span v-if="sameEpisode(current, entry.video)">
                {{ t('history.current') }} ·
              </span>
              {{ formatDate.format(entry.lastPlayedAtMs) }}
            </span>
          </button>
          <button
            v-if="entry.video.kind === 'age'"
            type="button"
            class="quiet icon-button history-original"
            :aria-label="t('history.original')"
            :title="t('history.original')"
            :disabled="resolving"
            @click="follow(entry.video, 'open')"
          >
            <Icon name="link" :size="17" />
          </button>
          <a
            v-else
            class="quiet icon-button history-original"
            :href="historyVideoURL(entry.video)"
            target="_blank"
            rel="noreferrer"
            :aria-label="t('history.original')"
            :title="t('history.original')"
          >
            <Icon name="link" :size="17" />
          </a>
          <button
            type="button"
            class="quiet icon-button history-copy"
            :aria-label="t('history.copy')"
            :title="t('history.copy')"
            :disabled="resolving"
            @click="follow(entry.video, 'copy')"
          >
            <Icon name="copy" :size="17" />
          </button>
          <button
            type="button"
            class="quiet icon-button history-delete"
            :disabled="history.saving || history.loading"
            :aria-label="
              t('history.remove', {
                title: videoTitle(entry.video),
              })
            "
            :title="t('history.removeShort')"
            @click="history.remove(entry.entryId)"
          >
            <Icon name="trash" :size="17" />
          </button>
        </li>
      </ol>
    </div>
    <div v-if="copyNotice" class="history-copy-result">
      <p class="hint" role="status">{{ t(copyNotice) }}</p>
      <input
        v-if="copyURL"
        ref="manualLink"
        :aria-label="t('history.copy')"
        :value="copyURL"
        readonly
        @focus="selectLink"
      />
    </div>
    <p class="hint history-footnote">{{ t('history.hint') }}</p>
    <p v-if="!canSelect" class="hint">{{ t('history.readOnly') }}</p>
  </section>
</template>
