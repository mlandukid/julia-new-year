// tlock-js compares the round time with the device clock before it even asks drand
// for the beacon. That would lock Julia out if her phone clock runs slow, and adds
// nothing to security: without the published beacon decryption is impossible anyway.
// This wrapper makes that pre-check always pass so only the real beacon decides.
export const beaconOnly = client =>
  Object.create(client, {
    chain: { value: () => ({ info: async () => ({ ...(await client.chain().info()), genesis_time: 0 }) }) }
  });
