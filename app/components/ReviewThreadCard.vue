<script setup lang="ts">
import type { ReviewThread } from '#shared/schema'

defineProps<{ thread: ReviewThread }>()
</script>

<template>
  <div
    class="overflow-hidden rounded-lg border border-default bg-elevated/60"
    :class="thread.isResolved ? 'opacity-70' : ''"
  >
    <div class="flex flex-wrap items-center gap-2 border-b border-default px-3 py-1.5 text-xs">
      <UIcon
        name="i-lucide-message-square-text"
        class="size-3.5 shrink-0 text-muted"
      />
      <span class="truncate font-mono text-dimmed">
        {{ thread.path }}<template v-if="thread.line">:{{ thread.line }}</template>
      </span>
      <UBadge
        v-if="thread.isResolved"
        label="Resuelto"
        color="neutral"
        variant="subtle"
        size="xs"
      />
      <UBadge
        v-if="thread.isOutdated"
        label="Obsoleto"
        color="warning"
        variant="subtle"
        size="xs"
      />
      <span class="ms-auto shrink-0 text-dimmed">
        {{ thread.comments.length }} {{ thread.comments.length === 1 ? 'comentario' : 'comentarios' }}
      </span>
    </div>

    <ul class="divide-y divide-default">
      <li
        v-for="comment in thread.comments"
        :key="comment.id"
        class="px-3 py-2.5"
      >
        <div class="flex items-center gap-2 text-xs">
          <span class="grid size-5 shrink-0 place-items-center rounded-full bg-accented text-[10px] font-semibold text-toned">
            {{ comment.author.login.slice(0, 1).toUpperCase() }}
          </span>
          <span class="font-medium text-highlighted">{{ comment.author.login }}</span>
          <span class="text-dimmed">{{ formatRelativeTime(comment.createdAt) }}</span>
          <a
            v-if="comment.url"
            :href="comment.url"
            target="_blank"
            rel="noopener noreferrer"
            class="ms-auto inline-flex size-5 items-center justify-center rounded text-muted hover:bg-accented hover:text-highlighted"
            aria-label="Abrir comentario en GitHub"
          >
            <UIcon
              name="i-lucide-external-link"
              class="size-3.5"
            />
          </a>
        </div>
        <p class="mt-1.5 text-sm leading-relaxed whitespace-pre-wrap text-toned">
          {{ comment.body }}
        </p>
      </li>
    </ul>
  </div>
</template>
