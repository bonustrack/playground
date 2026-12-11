import type { GameContext, System } from '../core/types';
import { buildBuildings } from './buildings';
import { createWorld } from './collision';
import { buildGround } from './ground';
import { buildLayout, seedOf } from './layout';
import { buildProps } from './props';

export function createWorldSystem(): System {
  let ground: { update: (time: number) => void } | null = null;
  let props: { update: (dt: number) => void } | null = null;
  let ctx: GameContext;
  return {
    name: 'world',
    init: async (context) => {
      ctx = context;
      const world = createWorld(buildLayout(seedOf(ctx.roomId)));
      world.setDamage(ctx.damage);
      ctx.provide('world', world);
      const load = ctx.textures.load;
      const surfaces = Promise.all([
        load('asphalt.jpg'),
        load('asphalt-normal.jpg', { color: false }),
        load('concrete.jpg'),
        load('concrete-normal.jpg', { color: false }),
        load('grass.jpg'),
        load('grass-normal.jpg', { color: false }),
        load('sand.jpg'),
        load('sand-normal.jpg', { color: false }),
        load('roof.jpg'),
        load('palm-frond.webp', { repeat: false }),
        load('palm-bark.jpg'),
      ]);
      const facades = Promise.all([
        load('facade-glass.jpg'),
        load('facade-deco.jpg'),
        load('facade-brick.jpg'),
        load('facade-condo.jpg'),
        load('facade-stone.jpg'),
        load('storefront.jpg'),
        load('storefront-cafe.jpg'),
        load('storefront-market.jpg'),
      ]);
      const [asphalt, asphaltNormal, concrete, concreteNormal, grass, grassNormal, sand, sandNormal, roof, frond, bark] = await surfaces;
      const [glass, deco, brick, condo, stone, shop, cafe, market] = await facades;
      ground = buildGround(ctx, { asphalt, asphaltNormal, concrete, concreteNormal, grass, grassNormal, sand, sandNormal });
      const buildings = buildBuildings(ctx, {
        facades: { glass, deco, brick, condo, stone },
        shops: { glass: shop, deco: cafe ?? shop, brick: market ?? shop, condo: cafe ?? shop, stone: shop },
        roof,
      });
      world.onBuildingHidden(buildings.setHidden);
      props = buildProps(ctx, { frond, bark });
    },
    update: (dt) => {
      ground?.update(ctx.clock.elapsed);
      props?.update(dt);
    },
  };
}
