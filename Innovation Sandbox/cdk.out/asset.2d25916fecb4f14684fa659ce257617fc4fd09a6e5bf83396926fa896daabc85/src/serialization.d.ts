/**
 * Serialization and deserialization for SandboxConfiguration
 * Requirements: 7.1, 7.2, 7.3, 7.4, 7.5, 8.1, 8.2, 8.3
 */
import { SandboxConfiguration } from './types';
/**
 * Result of a serialization or deserialization operation
 */
export type SerializationResult<T> = {
    success: true;
    value: T;
} | {
    success: false;
    error: string;
};
/**
 * Serializes a SandboxConfiguration to a JSON string.
 * Handles Date serialization to ISO 8601 format.
 *
 * Requirements: 7.1, 7.3, 8.1
 *
 * @param config - The SandboxConfiguration to serialize
 * @returns JSON string representation of the configuration
 */
export declare function serialize(config: SandboxConfiguration): string;
/**
 * Deserializes a JSON string to a SandboxConfiguration.
 * Validates all required fields are present and correctly typed.
 * Returns descriptive error on validation failure.
 *
 * Requirements: 7.2, 7.4, 7.5, 8.2
 *
 * @param json - The JSON string to deserialize
 * @returns SerializationResult containing either the parsed configuration or an error
 */
export declare function deserialize(json: string): SerializationResult<SandboxConfiguration>;
