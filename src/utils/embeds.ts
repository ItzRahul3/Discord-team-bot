import { EmbedBuilder } from "discord.js";
import { BRAND } from "../config/env";

export function baseEmbed(): EmbedBuilder {
  return new EmbedBuilder().setColor(BRAND.COLOR).setFooter({ text: BRAND.FOOTER }).setTimestamp();
}

export function successEmbed(title: string, description?: string): EmbedBuilder {
  return baseEmbed().setColor(0x2ecc71).setTitle(`✅ ${title}`).setDescription(description ?? null);
}

export function errorEmbed(title: string, description?: string): EmbedBuilder {
  return baseEmbed().setColor(0xe74c3c).setTitle(`❌ ${title}`).setDescription(description ?? null);
}

export function infoEmbed(title: string, description?: string): EmbedBuilder {
  return baseEmbed().setTitle(title).setDescription(description ?? null);
}
