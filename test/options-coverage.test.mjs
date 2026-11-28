// Every per-platform option the API takes (PostOptions in openapi.json) and the top-level thread
// and mediaFit must have a real field in Create a post and Validate a post, so a new API option
// cannot be left to the JSON fallback. openapi.json is refreshed from the API by CI.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { component } from "./lib/app.mjs";
import { spec } from "./lib/openapi.mjs";

const schemas = spec.components.schemas;
const deref = (schema) => (schema?.$ref ? schemas[schema.$ref.split("/").pop()] : schema);
const postOptions = deref(schemas.PostOptions).properties;

/** Field names of a Make spec (an array spec of one primitive has no names). */
const names = (fieldSpec) => (Array.isArray(fieldSpec) ? fieldSpec.map((field) => field.name) : []);

for (const id of ["createPost", "validatePost"]) {
  describe(`${id}: option fields match the API`, () => {
    const params = component("module", id).mappableParams;
    const param = (name) => params.find((p) => p.name === name);

    it("every PostOptions field has a field in its platform's collection", () => {
      const missing = [];
      for (const [platform, platformSchema] of Object.entries(postOptions)) {
        const collection = param(platform);
        const fields = collection?.type === "collection" ? names(collection.spec) : [];
        for (const field of Object.keys(deref(platformSchema).properties ?? {})) {
          if (!fields.includes(field)) missing.push(`${platform}.${field}`);
        }
      }
      assert.deepEqual(missing, [], `options without a field: ${missing.join(", ")}`);
    });

    it("no option field is unknown to the API", () => {
      const unknown = [];
      for (const [platform, platformSchema] of Object.entries(postOptions)) {
        const known = Object.keys(deref(platformSchema).properties ?? {});
        for (const field of names(param(platform)?.spec)) if (!known.includes(field)) unknown.push(`${platform}.${field}`);
      }
      assert.deepEqual(unknown, []);
    });

    it("structured options and the top-level thread have the API's item fields", () => {
      const threadItem = deref(schemas.ThreadItemInput).properties;
      const mediaFields = Object.keys(threadItem.media.items.properties);
      const checkThread = (field, where) => {
        assert.equal(field?.type, "array", `${where} is not an array`);
        assert.deepEqual(names(field.spec).sort(), Object.keys(threadItem).sort(), where);
        const media = field.spec.find((f) => f.name === "media");
        assert.deepEqual(names(media.spec).sort(), [...mediaFields].sort(), `${where}.media`);
      };
      checkThread(param("thread"), "thread");
      for (const [platform, platformSchema] of Object.entries(postOptions)) {
        if (deref(platformSchema).properties?.thread) {
          checkThread(param(platform).spec.find((f) => f.name === "thread"), `${platform}.thread`);
        }
      }
      assert.ok(param("mediaFit"), "mediaFit has no field");

      const field = (platform, name) => param(platform).spec.find((f) => f.name === name);
      const itemFields = (schema) => Object.keys(deref(schema).items?.properties ?? deref(deref(schema).items).properties).sort();
      const igTags = deref(postOptions.instagram).properties.userTags;
      assert.deepEqual(names(field("instagram", "userTags").spec).sort(), itemFields(igTags));
      const embed = schemas.DiscordEmbed;
      const embedField = field("discord", "embeds");
      assert.deepEqual(names(embedField.spec).sort(), Object.keys(embed.properties).sort());
      assert.deepEqual(
        names(embedField.spec.find((f) => f.name === "fields").spec).sort(),
        Object.keys(embed.properties.fields.items.properties).sort(),
      );
      assert.deepEqual(names(field("discord", "poll").spec).sort(), Object.keys(schemas.DiscordPoll.properties).sort());
    });
  });
}
