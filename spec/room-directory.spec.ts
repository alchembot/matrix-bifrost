import { describe, expect } from "vitest";
import { xml } from "@xmpp/client";
import { test as baseTest } from "./util/fixtures";
import { XMPP_MUC_DOMAIN } from "./util/containers/prosody";

const MUC_ROOM_LOCALPART = "e2eroom-directory";
const MUC_ROOM_JID = `${MUC_ROOM_LOCALPART}@${XMPP_MUC_DOMAIN}`;

const test = baseTest.override("testEnvOpts", () => ({
  config: {
    portals: {
      aliases: {
        "^_bifrost_(.+)$": {
          protocol: "xmpp-js",
          properties: {
            room: "regex:1",
            server: XMPP_MUC_DOMAIN,
          },
        },
      },
    },
  },
}));

interface ThirdPartyProtocol {
  instances: { instance_id: string; network_id: string }[];
}

describe("Room directory", () => {
  test("lists the XMPP network and its portal rooms in the room directory", async ({
    testEnv,
    alice,
  }) => {
    // Create the MUC: join it as its first occupant, then accept the default configuration.
    await testEnv.xmpp.send(
      xml(
        "presence",
        { to: `${MUC_ROOM_JID}/owner` },
        xml("x", { xmlns: "http://jabber.org/protocol/muc" }),
      ),
    );
    await testEnv.xmpp.iqCaller.request(
      xml(
        "iq",
        { type: "set", to: MUC_ROOM_JID },
        xml(
          "query",
          { xmlns: "http://jabber.org/protocol/muc#owner" },
          xml("x", { xmlns: "jabber:x:data", type: "submit" }),
        ),
      ),
    );

    const roomId = await alice.joinRoom(`#_bifrost_${MUC_ROOM_LOCALPART}:${testEnv.serverName}`);

    // The homeserver builds this list by asking each appservice for the protocols its
    // registration names, so a client can offer the network in its room directory.
    const protocols = (await alice.doRequest(
      "GET",
      "/_matrix/client/v3/thirdparty/protocols",
    )) as Record<string, ThirdPartyProtocol>;
    expect(Object.keys(protocols)).toContain("xmpp");

    const instanceId = protocols.xmpp.instances[0].instance_id;
    const { chunk } = (await alice.doRequest("POST", "/_matrix/client/v3/publicRooms", null, {
      third_party_instance_id: instanceId,
    })) as { chunk: { room_id: string }[] };
    expect(chunk.map((r) => r.room_id)).toContain(roomId);
  });
});
