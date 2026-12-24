<script setup lang="ts">
import { computed, nextTick, onUnmounted, ref, shallowRef, watch } from 'vue';

import FormFeedback from '../../components/FormFeedback.vue';
import Icon from '../../components/Icon.vue';
import Modal from '../../components/Modal.vue';
import {
  errorMessage,
  LocalizedError,
  message,
  t,
  translate,
  type Message,
} from '../../i18n';
import { LocalAdapter } from '../../player/adapters/local';
import {
  ageError,
  agePlayURL,
  initialAgeSource,
  loadCatalog,
  previewAge,
  type AgeCatalog,
  type AgeSelection,
} from '../../player/age/catalog';
import { HelperBridge } from '../../player/bilibili/bridge';
import { decodePreview } from '../../player/bilibili/media';
import { localFingerprint } from '../../player/fingerprint';
import {
  parseOnline,
  selectionInput,
  type OnlineSelection,
} from '../../player/online';
import {
  decodeMedia,
  isPlatformMedia,
  maxDirectURLBytes,
  type MediaDescriptor,
} from '../../transport/contracts';
import type { HistoryVideo } from '../../transport/history';
import HistoryPanel from '../history/HistoryPanel.vue';

const props = defineProps<{
  disabled?: boolean;
  roomId: string;
  onlineOnly?: boolean;
  historyEnabled?: boolean;
  inlineHistory?: boolean;
  currentMedia?: MediaDescriptor | null | undefined;
}>();
const emit = defineEmits<{ history: []; current: [] }>();
const historyOpen = ref(false);
const sourcesOpen = ref(false);
const source = ref<'online' | 'local'>('online');
const url = ref(''),
  part = ref(1),
  parts = ref(1),
  summary = ref(''),
  nativeSummary = ref<Message | ''>(''),
  error = ref<Message | ''>(''),
  working = ref(false);
const direct = computed(() => {
  if (source.value !== 'online' || !url.value.trim()) return false;
  try {
    return 'url' in parseOnline(url.value, part.value);
  } catch {
    return false;
  }
});
const fileName = ref('');
const catalog = shallowRef<AgeCatalog>();
// Keep the sharing notice visible below the field while the preview changes.
const previewInLabel = computed(
  () =>
    !!catalog.value ||
    (direct.value && !!(working.value || error.value || nativeSummary.value)),
);
const ageKey = ref('');
const episode = ref(0);
const ageSource = computed(() =>
  catalog.value?.sources.find((item) => item.sourceKey === ageKey.value),
);
const ageEpisode = computed(() =>
  ageSource.value?.episodes.find((item) => item.episode === episode.value),
);
// A source key from history takes precedence over the series page's current display order.
let ageSelection: AgeSelection | undefined;
let file: File | undefined,
  prepared: MediaDescriptor | undefined,
  bridge: HelperBridge | undefined;
let controller = new AbortController();
function invalidate(): void {
  controller.abort();
  controller = new AbortController();
  bridge?.close(2, false);
  bridge = undefined;
  prepared = undefined;
  summary.value = '';
  nativeSummary.value = '';
  error.value = '';
  working.value = false;
}
function resetInput(): void {
  invalidate();
  parts.value = 1;
  part.value = 1;
  catalog.value = undefined;
  ageSelection = undefined;
}
watch(() => props.roomId, invalidate);
function switchSource(value: 'local' | 'online'): void {
  if (working.value || props.disabled) return;
  invalidate();
  source.value = value;
}
function choose(selected?: File): void {
  if (!selected || props.disabled || working.value) return;
  invalidate();
  file = selected;
  fileName.value = selected.name;
}
function fileInput(event: Event): void {
  choose((event.target as HTMLInputElement).files?.[0]);
}
function drop(event: DragEvent): void {
  event.preventDefault();
  choose(event.dataTransfer?.files[0]);
}
async function prepareAge(
  inspection: HelperBridge,
  selected: AgeSelection,
  signal: AbortSignal,
): Promise<MediaDescriptor | undefined> {
  const { seriesId } = selected;
  if (!catalog.value) {
    const details = await loadCatalog(inspection, seriesId);
    if (signal.aborted) return;
    catalog.value = details;
    const initial = initialAgeSource(details.sources, selected);
    ageKey.value = initial?.sourceKey ?? '';
    episode.value = selected.episode ?? initial?.episodes[0]?.episode ?? 0;
  }
  const current = ageSource.value;
  if (!catalog.value.sources.some((item) => item.supported))
    throw new LocalizedError(message('age.noSource'));
  if (!current || !ageEpisode.value)
    throw new LocalizedError(message('age.changed'));
  const { sourceKey } = current;
  const number = episode.value;
  url.value = agePlayURL(seriesId, current.source, number);
  ageSelection = { kind: 'age', seriesId, sourceKey, episode: number };
  if (!current.supported) throw new LocalizedError(message('age.unsupported'));
  const durationMs = await previewAge(inspection, seriesId, sourceKey, number);
  if (signal.aborted) return;
  summary.value = catalog.value.title;
  return { kind: 'age', seriesId, sourceKey, episode: number, durationMs };
}

function changeAge(): void {
  invalidate();
  if (!ageEpisode.value) {
    error.value = message('age.chooseEpisode');
    return;
  }
  void prepare();
}

function result(media: MediaDescriptor) {
  return {
    media,
    ...(summary.value ? { title: summary.value } : {}),
    ...(media.kind === 'local' && file ? { file } : {}),
    ...(media.kind === 'age' && ageSource.value && ageEpisode.value
      ? {
          sourceName: ageSource.value.name,
          episodeTitle: ageEpisode.value.title,
        }
      : {}),
  };
}
async function prepare(stage: 'submit' | 'review' = 'submit') {
  if (working.value) return;
  if (prepared) return result(prepared);
  working.value = true;
  error.value = '';
  const signal = controller.signal;
  let local: LocalAdapter | undefined;
  let inspection: HelperBridge | undefined;
  let age = false;
  try {
    let media: MediaDescriptor;
    const selected =
      source.value === 'online'
        ? (ageSelection ?? parseOnline(url.value, part.value))
        : undefined;
    if (!selected || 'url' in selected) {
      const video = document.createElement('video');
      video.preload = 'auto';
      video.muted = true;
      local = new LocalAdapter(video);
      if (selected) {
        media = await local.loadDirect(selected, signal);
      } else {
        if (!file || !file.size)
          throw new LocalizedError(message('media.selectFirst'));
        const [digest] = await Promise.all([
          localFingerprint(file, props.roomId, signal),
          local.load(file, signal),
        ]);
        media = decodeMedia({
          kind: 'local',
          fingerprintVersion: 1,
          digest,
          sizeBytes: file.size,
          durationMs: local.getState().durationMs,
        });
      }
      if (signal.aborted) return;
      nativeSummary.value = message('media.summary', {
        name: selected ? new URL(selected.url).hostname : fileName.value,
        seconds: Math.round(media.durationMs / 1000),
      });
    } else {
      age = 'seriesId' in selected;
      inspection = new HelperBridge();
      bridge = inspection;
      await inspection.hello(true);
      if ('seriesId' in selected) {
        // A series or pasted episode must be reviewed before it changes the room.
        const candidate = await prepareAge(inspection, selected, signal);
        if (!candidate || signal.aborted) return;
        prepared = candidate;
        // Import has its own confirmation screen. Home and Change video show
        // the preview in place and require another explicit submission.
        return stage === 'review' ? result(candidate) : undefined;
      }
      const info = decodePreview(
        await inspection.call('preview', selected),
        selected,
      );
      if (signal.aborted) return;
      url.value = selectionInput(info);
      part.value = info.part;
      parts.value = info.parts;
      summary.value = info.title;
      media = {
        kind: 'bilibili',
        bvid: info.bvid,
        ...(info.episodeId ? { episodeId: info.episodeId } : {}),
        cid: info.cid,
        part: info.part,
        durationMs: Math.round(info.duration * 1000),
      };
    }
    if (signal.aborted) return;
    prepared = media;
    return result(media);
  } catch (reason) {
    if (!signal.aborted)
      error.value = age
        ? ageError(reason)
        : errorMessage(reason, 'media.prepareFailed');
  } finally {
    local?.dispose();
    inspection?.close(2, false);
    if (bridge === inspection) bridge = undefined;
    if (!signal.aborted) working.value = false;
  }
}
onUnmounted(() => {
  controller.abort();
  bridge?.close(2, false);
  file = undefined;
});
async function selectOnline(selection?: OnlineSelection): Promise<void> {
  if (props.disabled || working.value) return;
  switchSource('online');
  if (selection) {
    resetInput();
    url.value = selectionInput(selection);
    if ('seriesId' in selection) ageSelection = selection;
    else if ('part' in selection) {
      part.value = selection.part;
      parts.value = 0;
    }
  }
  await nextTick();
  document.getElementById('bilibili-url')?.focus();
}
async function selectLocal(): Promise<void> {
  if (props.disabled || working.value) return;
  switchSource('local');
  await nextTick();
  document.getElementById('create-local-video')?.focus();
}
function openHistory(): void {
  if (props.inlineHistory) historyOpen.value = true;
  else emit('history');
}
async function selectHistorical(video: HistoryVideo): Promise<void> {
  historyOpen.value = false;
  await selectOnline(video);
  await prepare();
}
defineExpose({ prepare, selectOnline, selectLocal, historyOpen });
</script>
<template>
  <div class="media-picker">
    <div v-if="!historyOpen" class="media-source-row">
      <div
        v-if="!onlineOnly"
        class="source-tabs"
        role="group"
        :aria-label="t('media.source')"
      >
        <button
          type="button"
          :aria-pressed="source === 'online'"
          :disabled="disabled || working"
          @click="switchSource('online')"
        >
          <Icon name="screen" />{{ t('media.online') }}
        </button>
        <button
          type="button"
          :aria-pressed="source === 'local'"
          :disabled="disabled || working"
          @click="switchSource('local')"
        >
          <Icon name="file" />{{ t('common.localFile') }}
        </button>
      </div>
      <button
        v-if="historyEnabled"
        type="button"
        class="quiet history-trigger"
        :aria-label="t('history.title')"
        :title="t('history.title')"
        :disabled="disabled || working"
        @click="openHistory"
      >
        <Icon name="history" :size="17" /><span>{{ t('history.title') }}</span>
      </button>
    </div>
    <template v-if="historyOpen">
      <button
        type="button"
        class="quiet history-back"
        @click="historyOpen = false"
      >
        {{ t('history.back') }}
      </button>
      <HistoryPanel
        :current="isPlatformMedia(currentMedia) ? currentMedia : undefined"
        @select="selectHistorical"
        @current="emit('current')"
      />
    </template>
    <template v-else>
      <template v-if="source === 'online'">
        <div class="online-label">
          <label
            for="bilibili-url"
            :class="{ 'visually-hidden': previewInLabel }"
            >{{ t('media.url') }}</label
          >
          <FormFeedback
            v-if="previewInLabel"
            class="media-preview"
            reserve
            :text="
              translate(error) ||
              (working
                ? t('common.preparingVideo')
                : (catalog?.title ?? translate(nativeSummary)))
            "
            :tone="
              error
                ? 'error'
                : working || !(summary || nativeSummary)
                  ? 'hint'
                  : 'success'
            "
          />
          <button
            v-else
            type="button"
            class="quiet sources-trigger"
            :aria-label="t('media.supportedSources')"
            aria-haspopup="dialog"
            @click="sourcesOpen = true"
          >
            <Icon name="info" :size="16" /><span>{{
              t('media.supportedSources')
            }}</span>
          </button>
        </div>
        <Modal
          v-if="sourcesOpen"
          class="sources-dialog"
          :title="t('media.supportedSources')"
          @close="sourcesOpen = false"
        >
          <ul class="source-list">
            <li>
              <strong>{{ t('media.bilibili') }}</strong>
              <span>{{ t('media.videoLinks') }}</span>
            </li>
            <li>
              <strong>{{ t('media.age') }}</strong>
              <span>{{ t('media.seriesLinks') }}</span>
            </li>
            <li>
              <strong>{{ t('media.direct') }}</strong>
              <span>{{ t('media.directLinks') }}</span>
            </li>
          </ul>
        </Modal>
        <div class="input-action media-input">
          <input
            id="bilibili-url"
            v-model="url"
            :readonly="disabled || working"
            :maxlength="maxDirectURLBytes + 1"
            :aria-describedby="direct ? 'direct-sharing' : undefined"
            autocomplete="off"
            :placeholder="t('media.urlPlaceholder')"
            autocapitalize="off"
            :spellcheck="false"
            @input="resetInput"
          /><button
            type="button"
            class="quiet"
            :disabled="disabled || working || !url.trim()"
            @click="prepare()"
          >
            <span class="stable-label">
              <span
                :data-inactive="working"
                :aria-hidden="working || undefined"
                >{{ t('media.preview') }}</span
              >
              <span
                :data-inactive="!working"
                :aria-hidden="!working || undefined"
                >{{ t('media.checking') }}</span
              >
            </span>
          </button>
        </div>
      </template>
      <div v-else class="file-drop" @dragover.prevent @drop="drop">
        <Icon name="file" :size="24" />
        <FormFeedback
          class="file-name"
          :text="
            translate(error) ||
            (working
              ? t('common.preparingVideo')
              : translate(nativeSummary) || fileName || t('media.bringVideo'))
          "
          :tone="error ? 'error' : nativeSummary ? 'success' : 'hint'"
          :announce="!!error || working || !!nativeSummary"
        />
        <span class="hint file-privacy">{{ t('media.fileHint') }}</span>
        <label class="file-button" for="create-local-video"
          ><span class="stable-label">
            <span
              :data-inactive="!!fileName"
              :aria-hidden="!!fileName || undefined"
              >{{ t('media.chooseFile') }}</span
            >
            <span
              :data-inactive="!fileName"
              :aria-hidden="!fileName || undefined"
              >{{ t('common.chooseAnother') }}</span
            >
          </span></label
        >
        <input
          id="create-local-video"
          class="visually-hidden"
          type="file"
          accept="video/*,.mkv"
          :disabled="disabled || working"
          @change="fileInput"
        />
      </div>
      <div v-if="source === 'online'" class="media-info">
        <div v-if="catalog" class="age-options">
          <select
            id="age-episode"
            v-model="episode"
            :disabled="disabled || working || !ageSource"
            :aria-label="t('age.episode')"
            @change="changeAge"
          >
            <option v-if="!ageEpisode" disabled :value="episode">
              {{
                episode
                  ? t('age.episodeNumber', { episode }) +
                    ' · ' +
                    t('age.unavailable')
                  : t('age.chooseEpisode')
              }}
            </option>
            <option
              v-for="item in ageSource?.episodes"
              :key="item.episode"
              :value="item.episode"
            >
              {{ item.title }}
            </option>
          </select>
          <select
            id="age-source"
            v-model="ageKey"
            :disabled="disabled || working"
            :aria-label="t('media.sourceName')"
            @change="changeAge"
          >
            <option v-if="!ageSource" disabled value="">
              {{ t('age.chooseSource') }}
            </option>
            <option
              v-for="item in catalog.sources"
              :key="item.sourceKey"
              :value="item.sourceKey"
              :disabled="!item.supported"
            >
              {{ item.name
              }}{{ item.supported ? '' : ' · ' + t('age.unavailable') }}
            </option>
          </select>
        </div>
        <div v-else-if="parts > 1 || part > 1" class="part-row">
          <label for="bilibili-part">{{ t('media.part') }}</label
          ><input
            id="bilibili-part"
            v-model.number="part"
            type="number"
            autocomplete="off"
            min="1"
            :max="parts || 10000"
            :readonly="disabled || working"
            @input="invalidate"
          /><span v-if="parts" class="hint">{{
            t('media.partTotal', { count: parts })
          }}</span>
        </div>
        <FormFeedback
          v-if="!catalog && !direct"
          reserve
          class="media-preview"
          :text="
            translate(error) ||
            (working
              ? t('common.preparingVideo')
              : summary || t('media.previewHint'))
          "
          :tone="error ? 'error' : working || !summary ? 'hint' : 'success'"
        />
        <p
          v-if="direct"
          id="direct-sharing"
          class="hint direct-share"
          role="status"
        >
          {{ t('media.directShare') }}
        </p>
      </div>
    </template>
  </div>
</template>
