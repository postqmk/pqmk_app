<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue'

import PqpSettings from '@/components/PqpSettings.vue'
import DeviceSwitcher from '@/components/DeviceSwitcher.vue'
import MenuItemControl from '@/components/MenuItemControl.vue'
import PageHeader from '@/components/PageHeader.vue'
import { useConnectionStore } from '@/stores/connection'
import { useLightingStore } from '@/stores/lighting'
import { useToastStore } from '@/stores/toast'
import { SUPPORTED_TYPES, isGroup, type MenuGroup, type MenuItem } from '@/via/menus'

const connection = useConnectionStore()
const lighting = useLightingStore()
const toast = useToastStore()

onMounted(async () => {
  if (lighting.loaded || connection.pqp) return
  try {
    await lighting.load()
  } catch (e) {
    toast.error(e, 'Could not read the lighting settings')
  }
})

// Changes are saved a moment after they're made; leaving the page saves them now
onBeforeUnmount(() => {
  if (connection.pqp) return
  lighting.save().catch((e: unknown) => toast.error(e, 'Could not save the lighting'))
})

function items(group: MenuGroup): MenuItem[] {
  return group.content.filter((e): e is MenuItem => !isGroup(e) && SUPPORTED_TYPES.includes(e.type))
}

function subgroups(group: MenuGroup): MenuGroup[] {
  return group.content.filter(isGroup)
}
</script>

<template>
  <main class="page">
    <PageHeader title="Lighting">
      <DeviceSwitcher />
    </PageHeader>

    <template v-if="connection.pqp?.sub(3)">
      <span class="muted"
        >Changes preview on the keyboard. Save each setting to keep it after restart.</span
      >
      <div class="groups"><PqpSettings :sub="connection.pqp.sub(3)!" /></div>
    </template>
    <p v-else-if="!lighting.loaded" class="muted">
      {{ lighting.busy ? 'Reading the lighting settings…' : '' }}
    </p>

    <template v-else>
      <section v-for="section in connection.menus" :key="section.label" class="section">
        <h2 v-if="connection.menus.length > 1" class="section-title">{{ section.label }}</h2>
        <div class="groups">
          <template v-for="group in section.content" :key="group.label">
            <section v-if="lighting.visible(group.showIf)" class="card group">
              <h2>{{ group.label }}</h2>
              <template v-for="item in items(group)" :key="item.content.join()">
                <MenuItemControl v-if="lighting.visible(item.showIf)" :item="item" />
              </template>
              <template v-for="sub in subgroups(group)" :key="sub.label">
                <div v-if="lighting.visible(sub.showIf)" class="subgroup">
                  <div class="overline">{{ sub.label }}</div>
                  <template v-for="item in items(sub)" :key="item.content.join()">
                    <MenuItemControl v-if="lighting.visible(item.showIf)" :item="item" />
                  </template>
                </div>
              </template>
            </section>
          </template>
        </div>
      </section>
    </template>
  </main>
</template>

<style scoped>
.page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.section-title {
  margin: 8px 0;
  font-size: 22px;
  font-weight: 400;
}

.groups {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(360px, 100%), 1fr));
  gap: 16px;
  align-items: start;
}

.group {
  display: flex;
  flex-direction: column;
  gap: 20px;
  --field-bg: var(--surface-container-low);
}

.subgroup {
  display: flex;
  flex-direction: column;
  gap: 16px;
  border-top: 1px solid var(--outline-variant);
  padding-top: 16px;
}
</style>
