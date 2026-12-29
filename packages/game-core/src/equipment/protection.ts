import type { PlayerState } from '../shared/types.js';

export function toggleEquipmentFavorite(player: PlayerState, itemId: string): PlayerState {
  if (!player.inventory.some(item => item.id === itemId)) return player;
  return { ...player, inventory: player.inventory.map(item =>
    item.id === itemId ? { ...item, favorite: !item.favorite } : item) };
}
