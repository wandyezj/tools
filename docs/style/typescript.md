# Style Guide - TypeScript

Generally, follow the [JavaScript style guide](javascript.md) when writing TypeScript.

## Formatting conventions

- Separate fields in interfaces, types, and classes with a blank line. If they have comments above them.

```typescript
interface InterfaceName {
    propertyA: any;
    propertyB: any;

    /**
     * Description of property C
     */
    propertyC: any;

}

```


- Separate enum fields with a blank line.
- Format comments on enum fields as multiline block comments using `/*`, with the message on its own ` * ` line and ` */` on a separate line. Do not use single-line comments or `/**` for enum fields.

```typescript
enum EnumName {
    /*
     * Description of field A.
     */
    FieldNameA = "FieldNameA",

    /*
     * Description of field B.
     */
    FieldNameB = "FieldNameB",
}
```
